import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import { wrongCode } from '../tests/support/totp'
import type { E2eData } from './support/db'
import {
  appCode,
  expect,
  freshIp,
  type Leader,
  open,
  test,
} from './support/fixtures'
import { emailTo } from './support/outbox'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// A school of its own where the worker's leader is faglig leder, so invites from one test never
// show in another's list.
async function leaderPage(
  browser: Browser,
  baseURL: string | undefined,
  leader: Leader,
  data: E2eData,
  viewport?: { width: number; height: number },
) {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    permissions: ['clipboard-read', 'clipboard-write'],
    ...(viewport ? { viewport } : {}),
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/personer`)
  return { school, context, page }
}

async function fillInvite(page: Page, email: string) {
  await page.getByRole('button', { name: 'Inviter person' }).click()
  const dialog = page.getByRole('dialog', { name: 'Inviter person' })
  await dialog.getByLabel('Fornavn').fill('Kari')
  await dialog.getByLabel('Etternavn').fill('Nordmann')
  await dialog.getByLabel('E-post').fill(email)
  return dialog
}

// Spec 0010, the happy path on the outbox: the leader invites a teacher by email; the teacher
// opens the emailed link in a fresh browser, sets a password and lands in the school, and the
// leader's page then shows "Aktiv" (AC-1, AC-3, AC-4, AC-5, AC-7, AC-8).
test('a faglig leder invites a teacher by email, and the teacher lands in the school', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const { school, context, page } = await leaderPage(
    browser,
    baseURL,
    leader,
    data,
  )
  const email = `e2e-laerer-${crypto.randomUUID().slice(0, 8)}@example.no`
  const dialog = await fillInvite(page, email)
  await expect(
    dialog.getByText('Trafikkskolen skal bruke godkjente trafikklærere'),
  ).toBeVisible()
  await noAxeViolations(page)
  await dialog
    .getByRole('button', { name: 'Send invitasjon på e-post' })
    .click()
  await expect(
    dialog.getByText(`Invitasjonen er lagt i kø til ${email}.`),
  ).toBeVisible()
  await data.adoptUserByEmail(email)
  await dialog.getByRole('button', { name: 'Ferdig' }).click()
  // People are rows (spec 0032, AC-11): the role and state on the second line.
  const row = page
    .getByRole('list', { name: 'Personer i skolen' })
    .getByRole('listitem')
    .filter({ hasText: 'Kari Nordmann' })
  await expect(row).toContainText('Invitert')
  await expect(row).not.toContainText(email)

  await expect.poll(() => emailTo(email), { timeout: 15_000 }).toBeTruthy()
  const mail = await emailTo(email)
  expect(mail?.template).toBe('member_invite')
  expect(mail?.text).toContain(`${school.name} har invitert deg som lærer.`)
  expect(mail?.text).not.toContain('Kari')
  const link = mail?.text.match(
    /https?:\/\/\S+\/invitasjon#t=[A-Za-z0-9_-]{43}/,
  )?.[0]
  expect(link).toBeTruthy()

  const fresh = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const invitee = await fresh.newPage()
  await invitee.goto(link ?? '')
  await expect(invitee.getByText('Du er invitert som lærer')).toBeVisible()
  await invitee.getByLabel('Nytt passord').fill('et-langt-og-godt-passord-e2e')
  await invitee
    .getByRole('button', { name: 'Godta og lagre passordet' })
    .click()
  await invitee.waitForURL(`**/s/${school.slug}/**`)
  await fresh.close()

  await page.reload()
  await expect(row.getByText('Aktiv')).toBeVisible()
  await context.close()
})

// A copied link shown once, "Kopier ny lenke" from the row menu, and "Trekk tilbake" after a
// confirm naming the person, on a phone (AC-5, AC-17).
test('a faglig leder copies a new link and withdraws an invite on a phone', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const { context, page } = await leaderPage(browser, baseURL, leader, data, {
    width: 390,
    height: 844,
  })
  const email = `e2e-kontor-${crypto.randomUUID().slice(0, 8)}@example.no`
  const dialog = await fillInvite(page, email)
  await dialog.getByLabel('Rolle').selectOption({ label: 'Kontor' })
  await dialog.getByRole('button', { name: 'Lag lenke i stedet' }).click()
  await expect(dialog.getByLabel('Invitasjonslenke')).toHaveValue(
    /\/invitasjon#t=[A-Za-z0-9_-]{43}$/,
  )
  await data.adoptUserByEmail(email)
  await dialog.getByRole('button', { name: 'Ferdig' }).click()

  await page.getByRole('button', { name: 'Valg for Kari Nordmann' }).click()
  await page.getByRole('menuitem', { name: 'Kopier ny lenke' }).click()
  const linkDialog = page.getByRole('dialog', {
    name: 'Ny lenke til Kari Nordmann',
  })
  await expect(linkDialog.getByLabel('Invitasjonslenke')).toHaveValue(
    /\/invitasjon#t=[A-Za-z0-9_-]{43}$/,
  )
  await noAxeViolations(page)
  await linkDialog.getByRole('button', { name: 'Ferdig' }).click()

  await page.getByRole('button', { name: 'Valg for Kari Nordmann' }).click()
  await page.getByRole('menuitem', { name: 'Trekk tilbake' }).click()
  const confirm = page.getByRole('dialog', {
    name: 'Trekke tilbake invitasjonen til Kari Nordmann?',
  })
  await noAxeViolations(page)
  await confirm.getByRole('button', { name: 'Trekk tilbake' }).click()
  await expect(page.getByText('Invitasjonen er trukket tilbake')).toBeVisible()
  await expect(page.getByText('Ingen innlogging')).toBeVisible()
  // Nothing waits any more, so the row offers the running actions instead (AC-5, AC-11).
  await page.getByRole('button', { name: 'Valg for Kari Nordmann' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Trekk tilbake' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('menuitem', { name: 'Endre rolle' }),
  ).toBeVisible()
  await context.close()
})

// Running people (AC-9 to AC-12): the role change, the reset email to the person's own address,
// then deactivate and "Vis deaktiverte" with "Aktiver igjen". The session was last confirmed 11
// minutes ago, so the role change first asks "Bekreft at det er deg" with the code from the app;
// the actions after it run without asking again (spec 0014, AC-7, AC-8).
test('a faglig leder changes a role, sends a reset, deactivates and activates again', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/personer`)

  const menu = page.getByRole('button', { name: 'Valg for E2E Testesen' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Endre rolle' }).click()
  const roleDialog = page.getByRole('dialog', {
    name: 'Endre rolle for E2E Testesen',
  })
  await roleDialog.getByLabel('Rolle').selectOption({ label: 'Kontor' })
  await noAxeViolations(page)
  await data.confirmSessions(leader.userId, 11)
  await roleDialog.getByRole('button', { name: 'Endre rolle' }).click()
  const stepUp = page.getByRole('dialog', { name: 'Bekreft at det er deg' })
  const codeField = stepUp.getByLabel(
    'Kode fra appen eller gjenopprettingskode',
  )
  await expect(codeField).toBeVisible()
  await noAxeViolations(page)
  await codeField.fill(wrongCode(appCode(leader) ?? ''))
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(stepUp.getByText('Koden stemmer ikke')).toBeVisible()
  await codeField.fill(appCode(leader) ?? '')
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(page.getByText('Rollen er endret')).toBeVisible()
  const people = page.getByRole('list', { name: 'Personer i skolen' })
  await expect(people.getByText(/^Kontor · /)).toBeVisible()

  await menu.click()
  await page
    .getByRole('menuitem', { name: 'Send e-post for nytt passord' })
    .click()
  const resetDialog = page.getByRole('dialog', {
    name: 'Sende e-post for nytt passord til E2E Testesen?',
  })
  // The leader is never shown the address or the link.
  await expect(resetDialog).not.toContainText(teacher.email)
  await resetDialog
    .getByRole('button', { name: 'Send e-post for nytt passord' })
    .click()
  await expect(page.getByText('E-posten er lagt i kø')).toBeVisible()
  await expect
    .poll(() => emailTo(teacher.email), { timeout: 15_000 })
    .toBeTruthy()
  expect((await emailTo(teacher.email))?.template).toBe('password_reset')

  await menu.click()
  await page.getByRole('menuitem', { name: 'Deaktiver' }).click()
  const bye = page.getByRole('dialog', { name: 'Deaktivere E2E Testesen?' })
  await bye.getByRole('button', { name: 'Deaktiver' }).click()
  await expect(page.getByText('Personen er deaktivert')).toBeVisible()
  await expect(menu).toHaveCount(0)

  await page.getByLabel('Vis deaktiverte').click()
  await expect(people.getByText(/ · Deaktivert/)).toBeVisible()
  await menu.click()
  await page.getByRole('menuitem', { name: 'Aktiver igjen' }).click()
  await page
    .getByRole('dialog', { name: 'Aktivere E2E Testesen igjen?' })
    .getByRole('button', { name: 'Aktiver igjen' })
    .click()
  await expect(page.getByText('Personen er aktivert igjen')).toBeVisible()
  // Both rows are active again, so no row says Deaktivert.
  await expect(people.getByText(/ · Deaktivert/)).toHaveCount(0)
  await context.close()
})
