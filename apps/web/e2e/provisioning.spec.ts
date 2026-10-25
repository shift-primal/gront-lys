import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  freshIp,
  open,
  signedInContext,
  signInWithForm,
  test,
} from './support/fixtures'
import { emailTo } from './support/outbox'
import { holdToasts, settled } from './support/settled'

async function noAxeViolations(page: Page) {
  // Contrast is read from the settled page, not a toast mid fade.
  const release = await holdToasts(page)
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  await release()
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
  // Leaving the field checks the number; the warning shows before the school is made. The
  // agreement is optional, so it waits behind "Flere detaljer" (spec 0032, AC-20).
  await page.getByRole('button', { name: /Flere detaljer/ }).click()
  await page.getByLabel('Dato signert').fill('2026-09-01')
  await expect(
    page.getByText('En annen skole har samme organisasjonsnummer'),
  ).toBeVisible()
  await noAxeViolations(page)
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
  await page.getByRole('button', { name: 'Lag lenke i stedet' }).click()
  const linkField = page.getByLabel('Invitasjonslenke')
  await expect(linkField).toHaveValue(/\/invitasjon#t=[A-Za-z0-9_-]{43}$/)
  const link = await linkField.inputValue()
  await expect(page.getByText('Invitert', { exact: true })).toBeVisible()
  await asAdmin.close()

  // The leader opens the link on a phone (AC-17).
  const fresh = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    viewport: { width: 390, height: 844 },
  })
  const invitee = await fresh.newPage()
  // A tab already on /invitasjon, from a link that is no good, reads the next link opened in it,
  // though only the fragment changes (issue 161).
  await invitee.goto(`/invitasjon#t=${'x'.repeat(43)}`)
  await expect(
    invitee.getByText(
      'Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny.',
    ),
  ).toBeVisible()
  await invitee.evaluate((hash) => {
    window.location.hash = hash
  }, new URL(link).hash)
  await expect(
    invitee.getByRole('heading', {
      name: `Velkommen til Fjordbyen Trafikkskole ${run}`,
    }),
  ).toBeVisible()
  // The token leaves the address bar at once (AC-10).
  expect(new URL(invitee.url()).hash).toBe('')
  await expect(invitee.getByLabel('E-post')).toHaveValue(email)
  await noAxeViolations(invitee)
  await invitee.getByLabel('Nytt passord').fill('et-langt-og-godt-passord-e2e')
  await invitee
    .getByRole('button', { name: 'Godta og lagre passordet' })
    .click()
  // A new faglig leder sets up two factor before the school opens (spec 0014, AC-4).
  await invitee.waitForURL('**/konto/to-trinn')
  await data.adoptUserByEmail(email)

  // The used link is not valid any more, and the page offers a way on (AC-10).
  await invitee.goto(link)
  await expect(
    invitee.getByText(
      'Lenken er ikke gyldig lenger. Be den som inviterte deg om en ny.',
    ),
  ).toBeVisible()
  await expect(
    invitee.getByRole('link', { name: 'Til forsiden' }),
  ).toHaveAttribute('href', '/')
  await fresh.close()
})

// Spec 0009, on the outbox: the admin invites by email and sees it queued with no link; the
// worker makes the link, the leader opens it from the email in a fresh browser, sets a password,
// lands in the school, and the address is now verified (AC-12, AC-13, AC-14, AC-15).
test('an admin invites a leader by email, and the emailed link lands them in the school', async ({
  browser,
  baseURL,
  admin,
  data,
}) => {
  const school = await data.school()
  const asAdmin = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: admin.storageState,
  })
  const page = await asAdmin.newPage()
  await open(page, `/admin/skoler/${school.id}`)
  const email = `e2e-epost-${crypto.randomUUID().slice(0, 8)}@example.no`
  await page.getByLabel('Fornavn').fill('Kari')
  await page.getByLabel('Etternavn').fill('Nordmann')
  await page.getByLabel('E-post').fill(email)
  await page.getByRole('button', { name: 'Send invitasjon på e-post' }).click()
  await expect(
    page.getByText(`Invitasjonen er lagt i kø til ${email}.`),
  ).toBeVisible()
  await expect(page.getByLabel('Invitasjonslenke')).toHaveCount(0)
  await data.adoptUserByEmail(email)
  await expect(
    page.getByRole('button', { name: 'Send på e-post igjen' }),
  ).toBeVisible()
  await noAxeViolations(page)

  await expect.poll(() => emailTo(email), { timeout: 15_000 }).toBeTruthy()
  const mail = await emailTo(email)
  expect(mail?.subject).toBe('Du er invitert til Grønt Lys')
  const link = mail?.text.match(
    /https?:\/\/\S+\/invitasjon#t=[A-Za-z0-9_-]{43}/,
  )?.[0]
  expect(link).toBeTruthy()
  // The status follows the row once the worker has sent it.
  await expect(async () => {
    await page.reload()
    await expect(page.getByText('E-post sendt')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await asAdmin.close()

  const fresh = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const invitee = await fresh.newPage()
  await invitee.goto(link ?? '')
  await expect(invitee.getByLabel('E-post')).toHaveValue(email)
  await invitee.getByLabel('Nytt passord').fill('et-langt-og-godt-passord-e2e')
  await invitee
    .getByRole('button', { name: 'Godta og lagre passordet' })
    .click()
  // A new faglig leder sets up two factor before the school opens (spec 0014, AC-4).
  await invitee.waitForURL('**/konto/to-trinn')
  expect(await data.emailVerified(email)).toBe(true)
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

// Spec 0008, milestone 2: "Kopier ny lenke" kills the old link, "Trekk tilbake" asks first, and a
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
    await page.getByRole('button', { name: 'Lag lenke i stedet' }).click()
    await expect(page.getByLabel('Invitasjonslenke')).toHaveValue(/#t=/)
    return page.getByLabel('Invitasjonslenke').inputValue()
  }
  const first = await invite('Eva')
  await page.getByRole('button', { name: 'Kopier ny lenke' }).click()
  await expect(page.getByLabel('Invitasjonslenke')).not.toHaveValue(first)
  // The row's buttons are disabled while the link is made; axe must not read them mid fade back.
  await expect(
    page.getByRole('button', { name: 'Kopier ny lenke' }),
  ).toBeEnabled()
  await expect(
    page.getByRole('button', { name: 'Trekk tilbake' }),
  ).toBeEnabled()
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
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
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
  // A new faglig leder sets up two factor before the school opens (spec 0014, AC-4).
  await invitee.waitForURL('**/konto/to-trinn')
  await fresh.close()
})

// Spec 0008, milestone 3: a system admin with no school lands on /admin and finds it in the
// account menu; a faglig leder never sees that link (AC-16).
test('a system admin lands on the admin area and finds it in the menu, a leader does not', async ({
  browser,
  baseURL,
  admin,
  leader,
}) => {
  const { context, page } = await signedInContext(browser, baseURL ?? '', admin)
  // `/` sends a system admin with no school on to /admin.
  await page.waitForURL('**/admin')
  await open(page, '/konto')
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Administrasjon' }).click()
  await page.waitForURL('**/admin')
  await context.close()

  const asLeader = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
  })
  const other = await asLeader.newPage()
  await open(other, '/konto')
  await other.getByRole('button', { name: 'Konto' }).click()
  await expect(other.getByRole('menuitem', { name: 'Logg ut' })).toBeVisible()
  await expect(
    other.getByRole('menuitem', { name: 'Administrasjon' }),
  ).toHaveCount(0)
  await asLeader.close()
})

// Spec 0008, milestone 3, at 390px: rename, pause (the leader sees the paused page), resume,
// and close with the address typed in full; a wrong address leaves the button off, and a closed
// school is read only for its leader and has no controls left (AC-6, AC-14, AC-17).
test('an admin renames, pauses, resumes and closes a school', async ({
  browser,
  baseURL,
  admin,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const asLeader = await signedInContext(browser, baseURL ?? '', account)
  // Pause, resume and close step up (spec 0014, AC-8); the worker's session may be older than
  // ten minutes by now, so it counts as just confirmed.
  await data.confirmSessions(admin.userId)

  const asAdmin = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: admin.storageState,
    viewport: { width: 390, height: 844 },
  })
  const page = await asAdmin.newPage()
  await open(page, `/admin/skoler/${school.id}`)

  const renamed = `${school.name} AS`
  await page.getByLabel('Navn på skolen').fill(renamed)
  await page.getByRole('button', { name: 'Lagre navnet' }).click()
  await expect(page.getByRole('heading', { name: renamed })).toBeVisible()

  await page.getByRole('button', { name: 'Sett på pause' }).click()
  await expect(page.getByRole('button', { name: 'Gjenoppta' })).toBeVisible()
  await expect(page.getByText('Satt på pause', { exact: true })).toBeVisible()
  await noAxeViolations(page)
  await asLeader.page.goto(`/s/${school.slug}`)
  await expect(
    asLeader.page.getByRole('heading', { name: 'Skolen er satt på pause' }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Gjenoppta' }).click()
  await expect(
    page.getByRole('button', { name: 'Sett på pause' }),
  ).toBeVisible()
  await asLeader.page.goto(`/s/${school.slug}`)
  await asLeader.page.waitForURL(`**/s/${school.slug}/**`)
  await expect(
    asLeader.page.getByRole('heading', { name: 'Skolen er satt på pause' }),
  ).toHaveCount(0)

  // The dialog opens from the keyboard, and only the full address turns its button on.
  await page.getByRole('button', { name: 'Avslutt skolen' }).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Avslutte skolen?' })
  await expect(dialog).toBeVisible()
  const confirm = dialog.getByRole('button', { name: 'Avslutt skolen' })
  await dialog.getByLabel('Adressen til skolen').fill(`${school.slug}-feil`)
  await expect(confirm).toBeDisabled()
  await noAxeViolations(page)
  await dialog.getByLabel('Adressen til skolen').fill(school.slug)
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Avsluttet', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sett på pause' })).toHaveCount(
    0,
  )
  await expect(page.getByRole('button', { name: 'Lagre navnet' })).toHaveCount(
    0,
  )
  await noAxeViolations(page)
  await asAdmin.close()

  await asLeader.page.goto(`/s/${school.slug}`)
  await expect(
    asLeader.page.getByText(
      'Skolen er avsluttet. Du kan lese, men ikke endre noe.',
    ),
  ).toBeVisible()
  await asLeader.context.close()
})
