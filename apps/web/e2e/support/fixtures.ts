import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  type Browser,
  type BrowserContextOptions,
  test as base,
  expect,
  type Page,
} from '@playwright/test'
import { type E2eAccount, type E2eData, type E2eSchool, e2eData } from './db'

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
  readonly storageState: string
}

// The page is interactive once TanStack Start has hydrated and removed its bootstrap object.
export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
}

export async function signInWithForm(page: Page, account: E2eAccount) {
  await page.getByLabel('E-post').fill(account.email)
  await page.getByLabel('Passord', { exact: true }).fill(account.password)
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
    extraHTTPHeaders: { 'x-forwarded-for': freshIp() },
    ...options,
  })
  const page = await context.newPage()
  await open(page, '/logg-inn')
  await signInWithForm(page, account)
  await page.waitForURL((url) => !url.pathname.startsWith('/logg-inn'))
  return { context, page }
}

export const test = base.extend<{ data: E2eData }, { leader: Leader }>({
  // Each test's own browser context comes from its own IP.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-forwarded-for': freshIp() })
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
      await data.member({ schoolId: first.id, userId: account.userId })
      await data.member({
        schoolId: second.id,
        userId: account.userId,
        role: 'teacher',
      })
      const baseURL = workerInfo.project.use.baseURL ?? ''
      const api = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: { 'x-forwarded-for': freshIp(), origin: baseURL },
      })
      const answer = await api.post('/api/auth/sign-in/email', {
        data: { email: account.email, password: account.password },
      })
      expect(answer.status(), 'leader sign in').toBe(200)
      const dir = join(workerInfo.project.outputDir, '.auth')
      mkdirSync(dir, { recursive: true })
      const storageState = join(dir, `leader-${workerInfo.workerIndex}.json`)
      await api.storageState({ path: storageState })
      await api.dispose()
      await use({ ...account, schools: [first, second], storageState })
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
