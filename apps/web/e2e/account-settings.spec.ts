import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import { wrongCode } from '../tests/support/totp'
import type { E2eAccount } from './support/db'
import {
  appCode,
  expect,
  freshIp,
  open,
  signedInContext,
  test,
} from './support/fixtures'
import { emailTo } from './support/outbox'
import { settled } from './support/settled'

// Spec 0014, milestone 4: the account settings of milestone 3 in a real browser, each new view
// and dialog with its own axe run (AC-17).
async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

async function newBrowser(browser: Browser, baseURL: string) {
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  return { context, page: await context.newPage() }
}

// The password step only; the caller decides what the code step does.
async function passwordStep(
  page: Page,
  account: E2eAccount,
  password?: string,
) {
  await open(page, '/logg-inn')
  await page.getByLabel('E-post').fill(account.email)
  await page
    .getByLabel('Passord', { exact: true })
    .fill(password ?? account.password)
  await page.getByRole('button', { name: 'Logg inn' }).click()
}

async function signOut(page: Page) {
  await page
    .getByRole('button', { name: /Konto$/ })
    .first()
    .click()
  await page.getByRole('menuitem', { name: 'Logg ut' }).click()
  await expect(page).toHaveURL(/\/logg-inn$/)
}

// "Bekreft at det er deg" with the code from the app, after one wrong code (AC-7).
async function passStepUp(page: Page, account: E2eAccount) {
  const stepUp = page.getByRole('dialog', { name: 'Bekreft at det er deg' })
  const field = stepUp.getByLabel('Kode fra appen eller gjenopprettingskode')
  await expect(field).toBeVisible()
  await noAxeViolations(page)
  await field.fill(wrongCode(appCode(account) ?? ''))
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(stepUp.getByText('Koden stemmer ikke')).toBeVisible()
  await field.fill(appCode(account) ?? '')
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(stepUp).toBeHidden()
}

function confirmButton(page: Page) {
  return page.getByRole('button', { name: 'Bekreft ny e-post' })
}

function linkIn(text: string | undefined): string {
  const link = text?.match(/https?:\/\/\S*\/bekreft-epost\?token=[\w-]+/)?.[0]
  if (!link) throw new Error('no email change link')
  return new URL(link).pathname + new URL(link).search
}

test('a remembered browser skips the code step until "Glem alle nettlesere" (AC-6)', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const { context, page } = await newBrowser(browser, baseURL ?? '')

  await passwordStep(page, account)
  const remember = page.getByLabel('Husk denne nettleseren i 30 dager')
  await expect(remember).toBeVisible()
  await noAxeViolations(page)
  await remember.check()
  await page.getByLabel('Kode fra appen').fill(appCode(account) ?? '')
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/`))

  // Signed out and back in: the password alone is enough in this browser.
  await signOut(page)
  await passwordStep(page, account)
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/`))

  await open(page, '/konto/to-trinn')
  await expect(page.getByText('1 nettleser huskes.')).toBeVisible()
  await noAxeViolations(page)
  await page.getByRole('button', { name: 'Glem alle nettlesere' }).click()
  await expect(page.getByText('Ingen nettlesere huskes.')).toBeVisible()

  await signOut(page)
  await passwordStep(page, account)
  await expect(
    page.getByRole('heading', { name: 'Skriv inn koden fra appen' }),
  ).toBeVisible()
  await context.close()
})

test('new recovery codes and turning two factor off each ask for the password, then a code step up (AC-5, AC-7)', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  // A teacher may turn two factor off; a faglig leder may only set it up again.
  await data.member({
    schoolId: school.id,
    userId: account.userId,
    role: 'teacher',
    twoFactor: true,
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
  )
  await open(page, '/konto/to-trinn')
  await expect(page.getByText('To-trinns innlogging er på.')).toBeVisible()
  await noAxeViolations(page)

  await data.confirmSessions(account.userId, 11)
  await page.getByRole('button', { name: 'Lag nye koder' }).click()
  const codes = page.getByRole('dialog', {
    name: 'Lage nye gjenopprettingskoder?',
  })
  await noAxeViolations(page)
  await codes.getByLabel('Passord', { exact: true }).fill('feil-passord-her')
  await codes.getByRole('button', { name: 'Lag nye koder' }).click()
  await passStepUp(page, account)
  await expect(codes.getByText('Feil passord')).toBeVisible()
  await codes.getByLabel('Passord', { exact: true }).fill(account.password)
  await codes.getByRole('button', { name: 'Lag nye koder' }).click()
  await expect(
    page
      .getByRole('list', { name: 'Gjenopprettingskodene dine' })
      .getByRole('listitem'),
  ).toHaveCount(10)
  await noAxeViolations(page)
  await page.getByLabel('Jeg har lagret kodene').check()
  await page.getByRole('button', { name: 'Fortsett' }).click()
  await expect(
    page.getByText('Du har 10 ubrukte gjenopprettingskoder.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Slå av' }).click()
  const off = page.getByRole('dialog', {
    name: 'Slå av to-trinns innlogging?',
  })
  await noAxeViolations(page)
  await off.getByLabel('Passord', { exact: true }).fill(account.password)
  await off.getByRole('button', { name: 'Slå av' }).click()
  await expect(
    page.getByText('To-trinns innlogging er slått av.'),
  ).toBeVisible()
  // The page is the setup again, which a teacher may leave.
  await expect(page.getByText('1. Bekreft passordet')).toBeVisible()
  await context.close()

  // The password alone signs in now.
  const fresh = await newBrowser(browser, baseURL ?? '')
  await passwordStep(fresh.page, account)
  await expect(fresh.page).toHaveURL(new RegExp(`/s/${school.slug}/`))
  await fresh.context.close()
})

test('a faglig leder sets two factor up again from "Ny telefon" (AC-5)', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
  )
  await open(page, '/konto/to-trinn')
  await expect(page.getByRole('button', { name: 'Slå av' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sett opp på nytt' }).click()
  const redo = page.getByRole('dialog', {
    name: 'Sette opp to-trinns innlogging på nytt?',
  })
  await redo.getByLabel('Passord', { exact: true }).fill(account.password)
  await redo.getByRole('button', { name: 'Sett opp på nytt' }).click()
  await expect(
    page.getByText('Rollen din krever to-trinns innlogging'),
  ).toBeVisible()
  await expect(page.getByText('1. Bekreft passordet')).toBeVisible()
  await context.close()
})

test('changing the password asks for a code step up, signs other browsers out, and the new password works (AC-9)', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const mine = await signedInContext(browser, baseURL ?? '', account)
  const other = await signedInContext(browser, baseURL ?? '', account)

  await open(mine.page, '/konto')
  await noAxeViolations(mine.page)
  const newPassword = 'en helt ny setning til kontoen'
  await mine.page.getByLabel('Nåværende passord').fill(account.password)
  await mine.page.getByLabel('Nytt passord', { exact: true }).fill(newPassword)
  await mine.page.getByLabel('Gjenta nytt passord').fill('noe annet her ja')
  await mine.page.getByRole('button', { name: 'Bytt passord' }).click()
  await expect(mine.page.getByText('Passordene er ikke like')).toBeVisible()
  await mine.page.getByLabel('Gjenta nytt passord').fill(newPassword)
  await data.confirmSessions(account.userId, 11)
  await mine.page.getByRole('button', { name: 'Bytt passord' }).click()
  await passStepUp(mine.page, account)
  await expect(
    mine.page.getByText(
      'Passordet er byttet. Du er logget ut på andre enheter.',
    ),
  ).toBeVisible()
  expect(await data.sessionCount(account.userId)).toBe(1)

  await other.page.goto(`/s/${school.slug}`)
  await expect(other.page).toHaveURL(/\/logg-inn\?til=/)
  await other.context.close()

  // This browser stays signed in, and its confirmation carries over.
  await open(mine.page, '/konto')
  await expect(
    mine.page.getByRole('heading', { name: 'Konto', exact: true }),
  ).toBeVisible()
  await mine.context.close()

  const fresh = await newBrowser(browser, baseURL ?? '')
  await passwordStep(fresh.page, account, newPassword)
  await fresh.page.getByLabel('Kode fra appen').fill(appCode(account) ?? '')
  await fresh.page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(fresh.page).toHaveURL(new RegExp(`/s/${school.slug}/`))
  await fresh.context.close()
})

test('changing the email: the old address approves, the new address confirms, and the new address signs in (AC-10)', async ({
  browser,
  baseURL,
  data,
}) => {
  // Two emails to wait for, and each link opened twice.
  test.slow()
  const school = await data.school()
  const account = await data.account()
  await data.member({
    schoolId: school.id,
    userId: account.userId,
    role: 'teacher',
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
  )
  const target = account.email.replace('@', '-ny@')

  await open(page, '/konto')
  await page.getByLabel('Ny e-post').fill(account.email.toUpperCase())
  await page.getByRole('button', { name: 'Bytt e-post' }).click()
  await expect(
    page.getByText('Dette er allerede e-postadressen din.'),
  ).toBeVisible()
  await page.getByLabel('Ny e-post').fill(target)
  await page.getByRole('button', { name: 'Bytt e-post' }).click()
  await expect(
    page.getByText(`Vi har sendt en e-post til ${account.email}.`),
  ).toBeVisible()
  await expect(
    page.getByText(`Venter på bekreftelse fra ${target}`),
  ).toBeVisible()
  await noAxeViolations(page)

  await expect
    .poll(async () => (await emailTo(account.email))?.template, {
      timeout: 15_000,
    })
    .toBe('email_change_approve')
  const approve = linkIn((await emailTo(account.email))?.text)

  // The link page signs nobody in, so a browser without a session opens it as well. Opening it
  // spends nothing (a mail scanner runs its scripts too): only "Bekreft ny e-post" does (#125).
  const mail = await newBrowser(browser, baseURL ?? '')
  await open(mail.page, approve)
  await expect(confirmButton(mail.page)).toBeVisible()
  // The token leaves the address bar.
  await expect(mail.page).toHaveURL(/\/bekreft-epost$/)
  await noAxeViolations(mail.page)
  await open(mail.page, approve)
  await confirmButton(mail.page).click()
  await expect(
    mail.page.getByRole('heading', {
      name: 'Sjekk innboksen til den nye adressen',
    }),
  ).toBeVisible()
  await expect(mail.page.locator('main')).toBeFocused()
  await noAxeViolations(mail.page)

  await expect
    .poll(async () => (await emailTo(target))?.template, { timeout: 15_000 })
    .toBe('email_change_confirm')
  await open(mail.page, linkIn((await emailTo(target))?.text))
  await confirmButton(mail.page).click()
  await expect(
    mail.page.getByRole('heading', { name: 'E-postadressen er byttet' }),
  ).toBeVisible()
  await noAxeViolations(mail.page)

  // A used link says so.
  await open(mail.page, approve)
  await confirmButton(mail.page).click()
  await expect(
    mail.page.getByRole('heading', { name: 'Lenken virker ikke' }),
  ).toBeVisible()
  await mail.context.close()

  // The browser that asked was not the one that opened the last link, so it is signed out.
  await page.goto(`/s/${school.slug}`)
  await expect(page).toHaveURL(/\/logg-inn\?til=/)
  await context.close()

  const fresh = await newBrowser(browser, baseURL ?? '')
  await passwordStep(fresh.page, { ...account, email: target })
  await expect(fresh.page).toHaveURL(new RegExp(`/s/${school.slug}/`))
  await fresh.context.close()
})
