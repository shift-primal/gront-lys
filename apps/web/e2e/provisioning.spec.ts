import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, freshIp, open, signInWithForm, test } from './support/fixtures'

async function noAxeViolations(page: Page) {
  // Overlays fade in over 150ms; read contrast from the settled state.
  await page.waitForTimeout(200)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// Spec 0008, the happy path: a system admin creates a school with its agreement and invites
// the first faglig leder; the link, opened in a fresh browser, sets a password and lands in the
// school (AC-5, AC-8, AC-10, AC-11). Anyone else gets the plain 404 (AC-2).
test('an admin creates a school, invites its leader, and the leader lands in it', async ({
  browser,
  baseURL,
  admin,
  data,
}) => {
  // Another school with the same org number, so the warning shows (AC-5).
  await data.school()
  const asAdmin = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: admin.storageState,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await asAdmin.newPage()
  await open(page, '/admin/skoler/ny')
  const run = crypto.randomUUID().slice(0, 8)
  await page.getByLabel('Navn på skolen').fill(`Fjordbyen Trafikkskole ${run}`)
  await expect(page.getByLabel('Adresse')).toHaveValue(
    `fjordbyen-trafikkskole-${run}`,
  )
  await page.getByLabel('Organisasjonsnummer').fill('910000004')
  // Leaving the field checks the number; the warning shows before the school is made.
  await page.getByLabel('Dato signert').fill('2026-09-01')
  await expect(
    page.getByText('En annen skole har samme organisasjonsnummer'),
  ).toBeVisible()
  await page.getByLabel('Avtaleversjon').fill('2026-10')
  await page.getByLabel('Signert av').fill('Ola Daglig')
  await page.getByRole('button', { name: 'Opprett skolen' }).click()
  await page.waitForURL(/\/admin\/skoler\/[0-9a-f-]{36}$/)
  const schoolId = new URL(page.url()).pathname.split('/').at(-1) ?? ''
  data.adoptSchool(schoolId)
  await expect(
    page.getByRole('heading', { name: `Fjordbyen Trafikkskole ${run}` }),
  ).toBeVisible()

  const email = `e2e-leder-${run}@example.no`
  await page.getByLabel('Fornavn').fill('Kari')
  await page.getByLabel('Etternavn').fill('Nordmann')
  await page.getByLabel('E-post').fill(email)
  await page.getByRole('button', { name: 'Lag invitasjonslenke' }).click()
  const linkField = page.getByLabel('Invitasjonslenke')
  await expect(linkField).toHaveValue(/\/invitasjon#t=[A-Za-z0-9_-]{43}$/)
  const link = await linkField.inputValue()
  await expect(page.getByText('Invitert', { exact: true })).toBeVisible()
  await asAdmin.close()

  const fresh = await browser.newContext({ baseURL, locale: 'nb-NO' })
  const invitee = await fresh.newPage()
  await invitee.goto(link)
  await expect(
    invitee.getByRole('heading', {
      name: `Velkommen til Fjordbyen Trafikkskole ${run}`,
    }),
  ).toBeVisible()
  // The token leaves the address bar at once (AC-10).
  expect(new URL(invitee.url()).hash).toBe('')
  await expect(invitee.getByLabel('E-post')).toHaveValue(email)
  await invitee.getByLabel('Nytt passord').fill('et-langt-og-godt-passord-e2e')
  await invitee
    .getByRole('button', { name: 'Godta og lagre passordet' })
    .click()
  await invitee.waitForURL(`**/s/fjordbyen-trafikkskole-${run}/**`)
  await data.adoptUserByEmail(email)

  // The used link is not valid any more.
  await invitee.goto(link)
  await expect(
    invitee.getByText(
      'Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny.',
    ),
  ).toBeVisible()
  await fresh.close()
})

test('the admin area is a plain 404 for a faglig leder and when signed out', async ({
  browser,
  baseURL,
  leader,
}) => {
  const asLeader = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
  })
  const page = await asLeader.newPage()
  const answer = await page.goto('/admin')
  expect(answer?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'Fant ikke siden' }),
  ).toBeVisible()
  await asLeader.close()

  const signedOut = await browser.newContext({ baseURL, locale: 'nb-NO' })
  const anonymous = await signedOut.newPage()
  const plain = await anonymous.goto('/admin/skoler/ny')
  expect(plain?.status()).toBe(404)
  expect(new URL(anonymous.url()).pathname).toBe('/admin/skoler/ny')
  await signedOut.close()
})

// Spec 0008, milestone 2: "Send ny lenke" kills the old link, "Trekk tilbake" asks first, and a
// re invite of the same email keeps the old names. An account that already has a password signs
// in through the link and accepts with "Godta" (AC-8, AC-9, AC-12).
test('an admin resends and withdraws, and an existing account accepts after signing in', async ({
  browser,
  baseURL,
  admin,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  const asAdmin = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: admin.storageState,
  })
  const page = await asAdmin.newPage()
  await open(page, `/admin/skoler/${school.id}`)
  const invite = async (givenName: string) => {
    await page.getByLabel('Fornavn').fill(givenName)
    await page.getByLabel('Etternavn').fill('Hansen')
    await page.getByLabel('E-post').fill(account.email.toUpperCase())
    await page.getByRole('button', { name: 'Lag invitasjonslenke' }).click()
    await expect(page.getByLabel('Invitasjonslenke')).toHaveValue(/#t=/)
    return page.getByLabel('Invitasjonslenke').inputValue()
  }
  const first = await invite('Eva')
  await page.getByRole('button', { name: 'Send ny lenke' }).click()
  await expect(page.getByLabel('Invitasjonslenke')).not.toHaveValue(first)
  await noAxeViolations(page)

  await page.getByRole('button', { name: 'Trekk tilbake' }).click()
  const dialog = page.getByRole('dialog', {
    name: 'Trekke tilbake invitasjonen?',
  })
  await expect(dialog).toBeVisible()
  await noAxeViolations(page)
  await dialog.getByRole('button', { name: 'Trekk tilbake' }).click()
  await expect(page.getByText('Ingen faglig leder')).toBeVisible()
  await expect(page.getByLabel('Invitasjonslenke')).toHaveCount(0)

  const link = await invite('Evelyn')
  await expect(
    page.getByText('Navnet fra forrige invitasjon beholdes'),
  ).toBeVisible()
  await asAdmin.close()

  // The replaced link is not valid; the live one asks the person to sign in first.
  const fresh = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-forwarded-for': freshIp() },
  })
  const invitee = await fresh.newPage()
  // Both links open in one tab, so the second changes only the fragment and reloads nothing.
  await invitee.goto(first)
  await expect(invitee.getByText('Lenken er ikke gyldig lenger.')).toBeVisible()
  await invitee.goto(link)
  await invitee
    .getByRole('link', { name: 'Logg inn for å godta invitasjonen' })
    .click()
  await invitee.waitForURL('**/logg-inn?til=*')
  await invitee.waitForLoadState('networkidle')
  await signInWithForm(invitee, account)
  await invitee.waitForURL('**/invitasjon')
  await expect(invitee.getByRole('button', { name: 'Godta' })).toBeVisible()
  await noAxeViolations(invitee)
  await invitee.getByRole('button', { name: 'Godta' }).click()
  await invitee.waitForURL(`**/s/${school.slug}/**`)
  await fresh.close()
})
