import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  appCode,
  expect,
  freshIp,
  open,
  signedInContext,
  test,
  unfoldAll,
} from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })

// A day some years from now, as a date input takes it.
function yearsAhead(years: number): string {
  const day = new Date()
  day.setUTCFullYear(day.getUTCFullYear() + years)
  return day.toISOString().slice(0, 10)
}

// Spec 0013, the happy path (AC-2, AC-3, AC-5 to AC-7, AC-10, AC-11, AC-16): the leader finds a
// teacher, fills in each section, sees the first aid warning, records the approval and the
// warning goes, on a phone.
test('a faglig leder keeps a teacher card on a phone', async ({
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
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere`)
  await expect(
    page.getByRole('heading', { name: 'Lærere', level: 1 }),
  ).toBeVisible()
  await noAxeViolations(page)

  await page.getByRole('searchbox', { name: 'Søk' }).fill('ingen slik person')
  await page.getByRole('button', { name: 'Søk' }).click()
  await expect(page.getByText('Ingen lærere passer søket.')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Søk' }).fill('kari')
  await page.getByRole('button', { name: 'Søk' }).click()
  await expect(page).toHaveURL(/sok=kari/)
  await page.getByRole('link', { name: 'Kari Nordmann' }).click()
  await expect(
    page.getByRole('heading', { name: 'Kari Nordmann', level: 1 }),
  ).toBeVisible()
  // Every section of the card opens folded (spec 0032, AC-17).
  await unfoldAll(page)
  await noAxeViolations(page)

  const contact = section(page, 'Kontakt')
  await contact.getByRole('button', { name: 'Endre' }).click()
  await contact.getByLabel('Mobil').fill('1234')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('Ugyldig telefonnummer')).toBeVisible()
  await contact.getByLabel('Mobil').fill('912 34 567')
  await contact.getByLabel('Læreren kan endre egen kontaktinfo').check()
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('91234567')).toBeVisible()

  const employment = section(page, 'Ansettelse')
  await employment.getByRole('button', { name: 'Endre' }).click()
  await employment.getByLabel('Ansatt fra').fill('2020-08-01')
  await employment.getByRole('button', { name: 'Lagre' }).click()
  await expect(employment.getByText('Fra 1. august 2020')).toBeVisible()

  const teaching = section(page, 'Undervisning')
  await teaching.getByRole('button', { name: 'Endre' }).click()
  await teaching.getByLabel('Underviser på trafikalt grunnkurs (TGK)').check()
  await teaching.getByLabel('Underviser i førstehjelp').check()
  await teaching.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    teaching.getByText(/instruktørgodkjenning fra Norsk Førstehjelpsråd/),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Legg til kompetanse' }).click()
  const dialog = page.getByRole('dialog', { name: 'Legg til kompetanse' })
  await dialog.getByLabel('Type').selectOption({
    label: 'Instruktørgodkjenning i førstehjelp (Norsk Førstehjelpsråd)',
  })
  await dialog.getByLabel('Gyldig fra').fill('2024-01-15')
  await dialog.getByLabel('Gyldig til').fill(yearsAhead(2))
  await noAxeViolations(page)
  await dialog.getByRole('button', { name: 'Lagre' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    teaching.getByText(/instruktørgodkjenning fra Norsk Førstehjelpsråd/),
  ).toHaveCount(0)
  await expect(
    page.getByText('Fra 15. januar 2024', { exact: false }),
  ).toBeVisible()

  // The list's rows name what each teacher teaches (spec 0032, AC-11).
  await open(page, `/s/${school.slug}/laerere`)
  const teachers = page.getByRole('list', { name: 'Lærere' })
  await expect(teachers).toContainText('TGK')
  await expect(teachers).toContainText('Førstehjelp')
  await context.close()
})

// Spec 0015, the thin thread (AC-2 to AC-4, AC-16): the leader adds two classes checked now and
// one to check later, confirms it, and every state shows, on a phone.
test('a faglig leder records and confirms class authorisations on a phone', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const memberId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Ola',
    familyName: 'Lærer',
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere/${memberId}`)
  // Every section of the card opens folded (spec 0032, AC-17).
  await unfoldAll(page)
  await expect(
    page.getByRole('heading', { name: 'Klassegodkjenninger', level: 2 }),
  ).toBeVisible()
  await expect(
    page.getByText('Ingen klassegodkjenninger registrert.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Legg til klasser' }).click()
  const add = page.getByRole('dialog', { name: 'Legg til klasser' })
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add.getByText('Velg minst én klasse')).toBeVisible()
  await expect(add.getByLabel('Klasse B med kode 78 (automat)')).toHaveCount(0)
  await add.getByLabel('Klasse B', { exact: true }).check()
  await add.getByLabel('Klasse BE', { exact: true }).check()
  await add.getByLabel('Sett hos Statens vegvesen (TSK)').check()
  const until = `${new Date().getUTCFullYear() + 3}-12-31`
  await add.getByLabel(/^Gyldig til, Klasse B(?!E)/).fill(until)
  await expect(add.getByLabel(/^Gyldig til, Klasse BE/)).toHaveValue(until)
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add.getByText('Du må bekrefte kontrollen')).toBeVisible()
  await add
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await noAxeViolations(page)
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()
  await expect(page.getByText('Gyldig', { exact: true })).toHaveCount(2)

  await page.getByRole('button', { name: 'Legg til klasser' }).click()
  await add.getByLabel('Klasse A2', { exact: true }).check()
  await add.getByLabel('Kontroller senere').check()
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()
  await expect(
    page.getByText('Venter på kontroll', { exact: true }),
  ).toBeVisible()

  await page
    .getByRole('button', { name: 'Registrer kontroll av Klasse A2' })
    .click()
  const confirm = page.getByRole('dialog', {
    name: 'Kontroll av godkjenningen i Klasse A2',
  })
  await confirm.getByLabel('Annen dokumentasjon').check()
  await confirm.getByLabel('Beskriv dokumentasjonen').fill('Attest fra Sverige')
  await confirm
    .getByLabel('Gyldig til')
    .fill(`${new Date().getUTCFullYear() + 2}-06-30`)
  await expect(
    confirm.getByText(
      'Godkjenningsperioder slutter vanligvis 31. desember. Sjekk datoen.',
    ),
  ).toBeVisible()
  await confirm
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await noAxeViolations(page)
  await confirm.getByRole('button', { name: 'Lagre' }).click()
  await expect(confirm).toBeHidden()
  await expect(page.getByText('Venter på kontroll')).toHaveCount(0)
  await expect(
    page.getByText(/annen dokumentasjon: Attest fra Sverige/),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Registrer ny kontroll av Klasse A2' }),
  ).toBeVisible()
  await noAxeViolations(page)

  // History, "Avslutt", "Fjern" and "Vis kontroller" (AC-5, AC-7).
  await page
    .getByRole('button', { name: 'Vis kontroller for Klasse A2' })
    .click()
  const checks = page.getByRole('dialog', { name: 'Kontroller av Klasse A2' })
  await expect(
    checks.getByText('Vist: annen dokumentasjon: Attest fra Sverige'),
  ).toBeVisible()
  await noAxeViolations(page)
  await checks.getByRole('button', { name: 'Lukk' }).last().click()
  await expect(checks).toBeHidden()

  await page.getByRole('button', { name: 'Avslutt Klasse BE' }).click()
  const end = page.getByRole('dialog', {
    name: 'Avslutte godkjenningen for Klasse BE?',
  })
  await expect(end.getByLabel(/^Avsluttet dato/)).not.toHaveValue('')
  await noAxeViolations(page)
  await end.getByRole('button', { name: 'Avslutt' }).click()
  await expect(end).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Historikk', level: 3 }),
  ).toBeVisible()
  await expect(page.getByText(/^Avsluttet /)).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Avslutt Klasse BE' }),
  ).toHaveCount(0)

  await page.getByRole('button', { name: 'Legg til klasser' }).click()
  await add.getByLabel('Klasse C1', { exact: true }).check()
  await add.getByLabel('Kontroller senere').check()
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()
  await expect(
    page.getByRole('button', { name: 'Fjern Klasse A2' }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Fjern Klasse C1' }).click()
  const remove = page.getByRole('dialog', { name: 'Fjerne Klasse C1?' })
  await remove.getByRole('button', { name: 'Fjern' }).click()
  await expect(remove).toBeHidden()
  await expect(page.getByText('Venter på kontroll')).toHaveCount(0)
  await noAxeViolations(page)

  // The list's "Klasser" cell and "Klasse" filter (AC-12).
  await open(page, `/s/${school.slug}/laerere`)
  await expect(page.getByRole('list', { name: 'Lærere' })).toContainText(
    'A2, B',
  )
  // "Klasse" sits in the Filtrer sheet (spec 0032, AC-11).
  const byClass = async (code: string) => {
    await page.getByRole('button', { name: /^Filtrer/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filtrer lærere' })
    await sheet.getByLabel('Klasse', { exact: true }).selectOption(code)
    await sheet.getByRole('button', { name: 'Vis lærere' }).click()
    await expect(sheet).toBeHidden()
  }
  await byClass('BE')
  await expect(page).toHaveURL(/klasse=BE/)
  await expect(page.getByText('Ola Lærer')).toHaveCount(0)
  await byClass('B')
  await expect(page.getByRole('link', { name: /^Ola Lærer/ })).toBeVisible()
  await noAxeViolations(page)
  await context.close()
})

// Spec 0015, deputy areas (AC-8 to AC-11): with T offered, a teacher with a checked T approval
// gets "Tildel" for Traktor only; assigning asks for step up and makes them a deputy, and ending
// the area makes them a teacher again.
test('a faglig leder assigns and ends a deputy area with step up', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.offerClass(school.id, 'T')
  const teacher = await data.account()
  const memberId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tora',
    familyName: 'Traktor',
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere/${memberId}`)
  // Every section of the card opens folded (spec 0032, AC-17).
  await unfoldAll(page)
  await expect(
    page.getByRole('heading', { name: 'Faglig medansvarlig', level: 2 }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Tildel Traktor (T)' }),
  ).toBeDisabled()
  await expect(page.getByText('Mangler gyldig godkjenning i T')).toBeVisible()
  await expect(
    page.getByText(
      'Meld skriftlig fra til Statens vegvesen straks når faglig medansvarlig byttes eller slutter i rollen, også når personene fortsetter ved skolen (trafikkopplæringsforskriften § 5-3 (6)).',
    ),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Legg til klasser' }).click()
  const add = page.getByRole('dialog', { name: 'Legg til klasser' })
  await add.getByLabel('Klasse T', { exact: true }).check()
  await add.getByLabel('Sett hos Statens vegvesen (TSK)').check()
  await add
    .getByLabel(/^Gyldig til, Klasse T/)
    .fill(`${new Date().getUTCFullYear() + 3}-12-31`)
  await add
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()

  await page.getByRole('button', { name: 'Tildel Traktor (T)' }).click()
  const assign = page.getByRole('dialog', { name: 'Tildel Traktor (T)' })
  await assign.getByRole('button', { name: 'Tildel' }).click()
  await expect(
    assign.getByText('Du må bekrefte undervisningspraksis'),
  ).toBeVisible()
  await assign
    .getByLabel('Tora Traktor har faktisk undervist i minst 3 år i T')
    .check()
  await noAxeViolations(page)
  await data.confirmSessions(leader.userId, 11)
  await assign.getByRole('button', { name: 'Tildel' }).click()
  const stepUp = page.getByRole('dialog', { name: 'Bekreft at det er deg' })
  await stepUp
    .getByLabel('Kode fra appen eller gjenopprettingskode')
    .fill(appCode(leader) ?? '')
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(assign).toBeHidden()
  await expect(page.getByText(/^Har området siden /)).toBeVisible()
  await noAxeViolations(page)

  await page.getByRole('button', { name: 'Avslutt Traktor (T)' }).click()
  const end = page.getByRole('dialog', {
    name: 'Avslutte Traktor (T) for Tora Traktor?',
  })
  await end.getByRole('button', { name: 'Avslutt' }).click()
  await expect(end).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Tidligere', level: 3 }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Tildel Traktor (T)' }),
  ).toBeEnabled()
  await context.close()
})

// The self path (AC-1, AC-4, AC-6): the teacher sees their own card through "Mitt kort",
// with no "Endre" until the leader allows the contact, then changes their mobile. The list is not
// theirs to open.
test('a teacher opens their own card and changes their mobile once allowed', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Ola',
    familyName: 'Lærer',
  })
  const own = await signedInContext(browser, baseURL ?? '', teacher)
  await open(own.page, `/s/${school.slug}/i-dag`)
  await own.page.getByRole('link', { name: 'Mitt kort' }).first().click()
  await expect(
    own.page.getByRole('heading', { name: 'Ola Lærer', level: 1 }),
  ).toBeVisible()
  await expect(own.page.getByRole('button', { name: 'Endre' })).toHaveCount(0)
  await noAxeViolations(own.page)

  const leaderContext = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const leaderPage = await leaderContext.newPage()
  await open(leaderPage, `/s/${school.slug}/laerere/${teacherId}`)
  // Every section of the card opens folded (spec 0032, AC-17).
  await unfoldAll(leaderPage)
  const leaderContact = section(leaderPage, 'Kontakt')
  await leaderContact.getByRole('button', { name: 'Endre' }).click()
  await leaderContact.getByLabel('Læreren kan endre egen kontaktinfo').check()
  await leaderContact.getByRole('button', { name: 'Lagre' }).click()
  await expect(leaderContact.getByText('Ja', { exact: true })).toBeVisible()
  await leaderContext.close()

  await open(own.page, `/s/${school.slug}/mitt-laererkort`)
  await unfoldAll(own.page)
  const contact = section(own.page, 'Kontakt')
  await expect(own.page.getByRole('button', { name: 'Endre' })).toHaveCount(1)
  await contact.getByRole('button', { name: 'Endre' }).click()
  await expect(
    contact.getByLabel('Læreren kan endre egen kontaktinfo'),
  ).toHaveCount(0)
  await contact.getByLabel('Mobil').fill('+47 900 00 000')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('+4790000000')).toBeVisible()

  // A page not for the role keeps the school's shell, and offers I dag (spec 0032, AC-5).
  await open(own.page, `/s/${school.slug}/laerere`)
  await expect(
    own.page.getByRole('heading', { name: 'Fant ikke siden' }),
  ).toBeVisible()
  await expect(own.page.getByRole('banner')).toContainText(school.name)
  await expect(
    own.page.getByRole('link', { name: 'Mitt kort' }).first(),
  ).toBeVisible()
  await expect(
    own.page.getByRole('link', { name: 'Til forsiden' }),
  ).toHaveCount(0)
  await own.page.getByRole('link', { name: 'Til I dag' }).click()
  await expect(own.page).toHaveURL(new RegExp(`/s/${school.slug}/i-dag$`))
  await expect(
    own.page.getByRole('heading', { name: 'I dag', level: 1 }),
  ).toBeVisible()
  await own.context.close()
})

// Spec 0030 (AC-2 to AC-10, AC-12): the leader opens "Godkjenninger", sees the teacher's
// expired B and the C the school does not offer, confirms B from the cell, finds the same check on
// the teacher card, and sorts the teacher list by regodkjenning; at 1280 and 390px.
test('a faglig leder checks and confirms approvals from the matrix', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  await data.leaderCourse(school.id, leaderId)
  await data.approvalPeriod(school.id, leaderId, 3)
  const teacher = await data.account()
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Aas',
  })
  await data.approvalPeriod(school.id, teacherId, 1)
  await data.offerClass(school.id, 'B')
  await data.authorisation({
    schoolId: school.id,
    memberId: leaderId,
    code: 'B',
    validUntil: `${new Date().getUTCFullYear() + 3}-12-31`,
  })
  await data.authorisation({
    schoolId: school.id,
    memberId: teacherId,
    code: 'B',
    validUntil: '2025-12-31',
  })
  await data.authorisation({
    schoolId: school.id,
    memberId: teacherId,
    code: 'C',
    validUntil: `${new Date().getUTCFullYear() + 3}-12-31`,
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 1280, height: 900 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere`)
  const tab = page.getByRole('link', { name: 'Godkjenninger' })
  await tab.click()
  await expect(page).toHaveURL(/\/laerere\/godkjenninger$/)
  await expect(tab).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByRole('columnheader', { name: 'Klasse C (tilbys ikke)' }),
  ).toBeVisible()
  const row = page.getByRole('row', { name: /Kari Aas/ })
  await expect(row.getByText(/^Utløpt /)).toBeVisible()
  await expect(row.getByText(/^Gyldig til /)).toBeVisible()
  await noAxeViolations(page)

  await row
    .getByRole('button', {
      name: 'Registrer ny kontroll av Klasse B for Kari Aas',
    })
    .click()
  const confirm = page.getByRole('dialog', {
    name: 'Kontroll av godkjenningen i Klasse B',
  })
  await confirm.getByLabel('Sett hos Statens vegvesen (TSK)').check()
  await confirm
    .getByLabel('Gyldig til')
    .fill(`${new Date().getUTCFullYear() + 4}-12-31`)
  await confirm
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await confirm.getByRole('button', { name: 'Lagre' }).click()
  await expect(confirm).toBeHidden()
  await expect(row.getByText(/^Utløpt /)).toHaveCount(0)
  await expect(row.getByText(/^Gyldig til /)).toHaveCount(2)

  // The same row on the card (AC-8).
  await row.getByRole('link', { name: 'Kari Aas' }).click()
  await expect(page).toHaveURL(new RegExp(`/laerere/${teacherId}`))
  await expect(
    page.getByRole('heading', { level: 1, name: 'Kari Aas' }),
  ).toBeVisible()
  await unfoldAll(page)
  const section = page.getByRole('region', { name: 'Klassegodkjenninger' })
  await expect(section).toContainText(
    `Gyldig til 31. desember ${new Date().getUTCFullYear() + 4}`,
  )

  // The teacher list by regodkjenning, soonest first (AC-10).
  // The order sits in the Filtrer sheet (spec 0032, AC-11).
  await open(page, `/s/${school.slug}/laerere`)
  await page.getByRole('button', { name: /^Filtrer/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Filtrer lærere' })
  await sheet.getByRole('radio', { name: 'Regodkjenning' }).check()
  await sheet.getByRole('button', { name: 'Vis lærere' }).click()
  await expect(page).toHaveURL(/sorter=regodkjenning/)
  await expect(
    page.getByRole('list', { name: 'Lærere' }).getByRole('listitem').first(),
  ).toContainText('Kari Aas')
  await noAxeViolations(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `/s/${school.slug}/laerere/godkjenninger`)
  await expect(
    page.getByRole('link', { name: 'Kari Aas' }).first(),
  ).toBeVisible()
  await noAxeViolations(page)
  await context.close()
})

// AC-1: a teacher gets the not found page.
test('the matrix is the faglig leder’s alone', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    teacher,
  )
  await open(page, `/s/${school.slug}/laerere/godkjenninger`)
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Lærere')
  await expect(page.getByRole('table')).toHaveCount(0)
  await context.close()
})
