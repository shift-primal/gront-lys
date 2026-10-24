import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  test as base,
  expect,
  type Page,
  type PlaywrightWorkerArgs,
  type WorkerInfo,
} from '@playwright/test'
import { totpCode } from '../../tests/support/totp'
import {
  type E2eAccount,
  type E2eData,
  type E2eSchool,
  e2eData,
  totpKeyOf,
} from './db'

export { expect }

let ipCounter = 0

// Every sign in comes from its own documentation address, so Better Auth's per IP limit
// (5 a minute) never trips across parallel tests, and the session list shows a real IP.
export function freshIp(): string {
  ipCounter += 1
  const worker = Number(process.env.TEST_WORKER_INDEX ?? 0)
  return `10.${(worker % 200) + 1}.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`
}

export type Leader = E2eAccount & {
  readonly schools: readonly E2eSchool[]
  // The leader's member id in the first school, for the routes that open their own card.
  readonly memberId: string
  readonly storageState: string
}

export type Admin = E2eAccount & { readonly storageState: string }

// A case the worker's faglig leder reported, in a school of its own, so the shared leader's
// inbox stays empty for the other tests.
export type CaseFile = { readonly slug: string; readonly reference: string }

// The page is interactive once TanStack Start has hydrated and removed its bootstrap object.
export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
}

// Opens a record's or a card's folded section (spec 0032, AC-17) unless it is open already.
export async function unfold(page: Page, name: string) {
  // A click before hydration would do nothing.
  await page.waitForFunction(() => !('$_TSR' in window))
  const toggle = page
    .getByRole('region', { name, exact: true })
    .getByRole('button', { name, exact: true })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click()
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
}

// Opens every folded section of the page's record or card at once.
export async function unfoldAll(page: Page) {
  await page.waitForFunction(() => !('$_TSR' in window))
  const folded = page.locator('main [data-fold-toggle][aria-expanded="false"]')
  // Each click takes one out of the match, so always the first that is left.
  while ((await folded.count()) > 0) await folded.first().click()
}

// A Meld form saves and stays put with its receipt (spec 0032, AC-19); this opens the new case.
export async function openReceiptCase(page: Page) {
  await page.getByRole('link', { name: 'Åpne saken' }).click()
  // MØT-1 reaches the address bar as M%C3%98T-1.
  await page.waitForURL(/\/saker\/[^/?]+-\d+$/)
}

// The code an authenticator app shows now for an account given two factor here (spec 0014).
export function appCode(account: E2eAccount): string | undefined {
  const key = totpKeyOf(account.userId)
  return key ? totpCode(Buffer.from(key, 'utf8')) : undefined
}

// An account with two factor also passes the code step, as a person with the app would.
export async function signInWithForm(page: Page, account: E2eAccount) {
  await page.getByLabel('E-post').fill(account.email)
  await page.getByLabel('Passord', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  const code = appCode(account)
  if (!code) return
  // A wrong password stays on the password step with its message.
  const field = page.getByLabel('Kode fra appen')
  const refused = page.getByRole('alert').filter({ hasText: /\S/ })
  await expect(field.or(refused)).toBeVisible()
  if (await refused.isVisible()) return
  await field.fill(code)
  await page.getByRole('button', { name: 'Logg inn' }).click()
}

// A browser context of its own, signed in through the form, from its own IP.
export async function signedInContext(
  browser: Browser,
  baseURL: string,
  account: E2eAccount,
  options: BrowserContextOptions = {},
) {
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    ...options,
  })
  const page = await context.newPage()
  await open(page, '/logg-inn')
  await signInWithForm(page, account)
  await page.waitForURL((url) => !url.pathname.startsWith('/logg-inn'))
  return { context, page }
}

// Signs in through the API once and saves the session for browser contexts to reuse.
async function storedSession(
  playwright: PlaywrightWorkerArgs['playwright'],
  workerInfo: WorkerInfo,
  account: E2eAccount,
  name: string,
): Promise<string> {
  const baseURL = workerInfo.project.use.baseURL ?? ''
  const api = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-real-ip': freshIp(), origin: baseURL },
  })
  const answer = await api.post('/api/auth/sign-in/email', {
    data: { email: account.email, password: account.password },
  })
  expect(answer.status(), `${name} sign in`).toBe(200)
  const code = appCode(account)
  if (code) {
    const verified = await api.post('/api/auth/two-factor/verify-totp', {
      data: { code },
    })
    expect(verified.status(), `${name} code step`).toBe(200)
  }
  const dir = join(workerInfo.project.outputDir, '.auth')
  mkdirSync(dir, { recursive: true })
  const storageState = join(dir, `${name}-${workerInfo.workerIndex}.json`)
  await api.storageState({ path: storageState })
  await api.dispose()
  return storageState
}

// What the browser refused under the Content Security Policy since the last call, from any page
// of a watched context in this worker. Tests in a worker run one at a time.
const cspRefusals: string[] = []
const watched = new WeakSet<BrowserContext>()

function watchCsp(context: BrowserContext) {
  if (watched.has(context)) return
  watched.add(context)
  context.on('console', (message) => {
    if (
      message.type() === 'error' &&
      message.text().includes('Content Security Policy')
    ) {
      cspRefusals.push(`${message.text()} ${message.page()?.url() ?? ''}`)
    }
  })
}

export function takeCspRefusals(): string[] {
  return cspRefusals.splice(0)
}

export const test = base.extend<
  { data: E2eData; cspGuard: undefined },
  { leader: Leader; admin: Admin; caseFile: () => Promise<CaseFile> }
>({
  // Every browser context in the worker reports what the Content Security Policy refused, and
  // each test fails on a refusal from any of its pages, so a missing nonce shows up on whichever
  // page first loses it (#127).
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await newContext(options)
        watchCsp(context)
        return context
      }
      await use(browser)
    },
    { scope: 'worker' },
  ],

  context: async ({ context }, use) => {
    watchCsp(context)
    await use(context)
  },

  cspGuard: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern
    async ({}, use) => {
      takeCspRefusals()
      await use(undefined)
      expect(
        takeCspRefusals(),
        'refused by the Content Security Policy',
      ).toEqual([])
    },
    { auto: true },
  ],

  // Each test's own browser context comes from its own IP.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-real-ip': freshIp() })
  },

  // Rows a single test needs, removed when it ends.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern
  data: async ({}, use) => {
    const data = e2eData()
    await use(data)
    await data.cleanup()
  },

  // One faglig leder per worker, in two schools (leader in the first, teacher in the second),
  // signed in once through the API. Tests that only look at pages share this session; a test
  // that signs out or ends sessions makes its own account with `data`.
  leader: [
    async ({ playwright }, use, workerInfo) => {
      const data = e2eData()
      const first = await data.school()
      const second = await data.school()
      const account = await data.account()
      const memberId = await data.member({
        schoolId: first.id,
        userId: account.userId,
      })
      await data.member({
        schoolId: second.id,
        userId: account.userId,
        role: 'teacher',
      })
      const storageState = await storedSession(
        playwright,
        workerInfo,
        account,
        'leader',
      )
      await use({
        ...account,
        schools: [first, second],
        memberId,
        storageState,
      })
      await data.cleanup()
    },
    { scope: 'worker' },
  ],

  // One system admin per worker with no school, signed in once (spec 0008).
  admin: [
    async ({ playwright }, use, workerInfo) => {
      const data = e2eData()
      const account = await data.account()
      await data.systemAdmin(account.userId)
      const storageState = await storedSession(
        playwright,
        workerInfo,
        account,
        'admin',
      )
      await use({ ...account, storageState })
      await data.cleanup()
    },
    { scope: 'worker' },
  ],

  // Made on first use only, through Meld avvik, so only the tests that open the case page
  // pay for it (spec 0007, AC-15).
  caseFile: [
    async ({ browser, leader }, use, workerInfo) => {
      const data = e2eData()
      let made: Promise<CaseFile> | undefined
      const report = async (): Promise<CaseFile> => {
        const school = await data.school()
        await data.member({ schoolId: school.id, userId: leader.userId })
        const context = await browser.newContext({
          baseURL: workerInfo.project.use.baseURL,
          locale: 'nb-NO',
          storageState: leader.storageState,
          extraHTTPHeaders: { 'x-real-ip': freshIp() },
        })
        const page = await context.newPage()
        await open(page, `/s/${school.slug}/meld/avvik`)
        await page
          .getByLabel('Hva slags avvik?')
          .selectOption({ label: 'Feil eller skade på kjøretøy' })
        await page.getByLabel('Kort tittel').fill('Glemte speilkontroll')
        await page
          .getByLabel('Hva skjedde?')
          .fill('Elev E-4821 glemte speilet før feltskifte.')
        // The optional fields wait behind "Flere detaljer" (spec 0032, AC-20).
        await page.getByRole('button', { name: /Flere detaljer/ }).click()
        await page.getByLabel('Kjøretøy').fill('Bil 3')
        await page
          .getByLabel('Hvor alvorlig er det?')
          .selectOption({ label: 'Høy' })
        await page.getByRole('button', { name: 'Meld avvik' }).click()
        // The page stays on the form and shows the receipt (spec 0032, AC-19).
        await expect(
          page.getByRole('link', { name: 'Åpne saken' }),
        ).toHaveAttribute('href', `/s/${school.slug}/saker/AVV-1`)
        await context.close()
        return { slug: school.slug, reference: 'AVV-1' }
      }
      await use(() => {
        made ??= report()
        return made
      })
      await data.cleanup()
    },
    { scope: 'worker' },
  ],
})

// Tests that look at a school page as the worker's faglig leder, with their stored session.
export const schoolTest = test.extend({
  storageState: async ({ leader }, use) => {
    await use(leader.storageState)
  },
})

export function schoolHome(leader: Leader): string {
  return `/s/${leader.schools[0]?.slug ?? ''}`
}
