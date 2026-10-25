import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  open,
  openReceiptCase,
  signedInContext,
  test,
  unfold,
} from './support/fixtures'
import { holdToasts, settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const tablet = { width: 820, height: 1180 }

async function axeViolations(page: Page) {
  const release = await holdToasts(page)
  await settled(page)
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  await release()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

// Today and yesterday in Europe/Oslo, as the server reckons them.
function osloDay(at: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(
    at,
  )
}

function dayBefore(day: string): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

// Spec 0021, AC-2 to AC-5: a teacher reports a TEA deviation from the inbox at 390px, the form
// refuses a fødselsnummer and hides the TSK date for training never reported, the receipt names
// the reference, and the case page shows the reporter their report only. The faglig leder sees
// the title without the elevnummer, the four day chip, the deadline's help text and "Start
// retting" (spec 0035).

test('a teacher reports a TEA deviation, and the faglig leder sees it ready to start', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`
  const today = osloDay(new Date())
  const trainingOn = dayBefore(today)
  const [year, month, day] = trainingOn.split('-')
  const title = `Ikke meldt inn, B, ${day}.${month}.${year}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const page = asTeacher.page
  // The form opens from Meld, on its own address (spec 0032, AC-19).
  await open(page, `${base}/meld/tea`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Meld TEA-avvik' }),
  ).toBeVisible()
  await expect(page.getByLabel('Når ble feilen oppdaget?')).toHaveValue(today)
  expect(await axeViolations(page), 'axe on the form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // Eleven digits, the length of a fødselsnummer, is refused on the field, not cut short.
  await page.getByLabel('Elevnummer').fill('12345678901')
  await page.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await page
    .getByLabel('Hva er feil?')
    .selectOption({ label: 'Ikke meldt inn' })
  // Training never reported has no TSK date to give.
  await expect(
    page.getByLabel('Når ble opplæringen meldt inn i TSK?'),
  ).toHaveCount(0)
  await page.getByLabel('Når ble opplæringen gjennomført?').fill(trainingOn)
  await page
    .getByLabel('Hvor ble feilen oppdaget?')
    .selectOption({ label: 'Ved innmelding' })
  await page.getByRole('button', { name: 'Meld TEA-avvik' }).click()
  await expect(page.getByText('Skriv elevnummeret, bare tall')).toBeVisible()
  expect(await axeViolations(page), 'axe on the errors').toEqual([])

  // By keyboard from here: the right elevnummer, then send.
  await page.getByLabel('Elevnummer').fill('40213')
  await page.getByRole('button', { name: 'Meld TEA-avvik' }).focus()
  await page.keyboard.press('Enter')

  // The receipt band, with focus on its heading (spec 0032, AC-19).
  const receipt = page.getByRole('heading', {
    name: 'TEA-avvik TEA-1 er meldt',
  })
  await expect(receipt).toBeVisible()
  await expect(receipt).toBeFocused()
  await expect(page.getByText('Faglig leder følger det opp.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the receipt').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The reporter's case page: their report with the elevnummer, nothing of the handling.
  await openReceiptCase(page)
  const main = page.getByRole('main')
  await expect(
    main.getByRole('heading', { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main.getByRole('heading', { name: 'Meldingen', exact: true }),
  ).toBeVisible()
  await expect(main.getByText('40213')).toBeVisible()
  await expect(
    main.getByRole('heading', { name: 'Vurdering av meldingen' }),
  ).toHaveCount(0)
  expect(await axeViolations(page), 'axe on the reporter’s page').toEqual([])
  await asTeacher.context.close()

  // The faglig leder: the title without the elevnummer in the inbox, the chip and the triage.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const lp = asLeader.page
  await open(lp, `${base}/i-dag`)
  await expect(lp.getByText(title)).toBeVisible()
  await expect(lp.getByText('40213')).toHaveCount(0)
  await open(lp, `${base}/saker/TEA-1`)
  const lm = lp.getByRole('main')
  // The facts strip counts the days (spec 0032, AC-13); how it was worked out is under
  // "Ansvar og frist".
  await expect(
    lm.getByText('om 3 dager').filter({ visible: true }).first(),
  ).toBeVisible()
  await unfold(lp, 'Ansvar og frist')
  await expect(lm.getByText('Beregnet fra opplæringsdatoen')).toBeVisible()
  await expect(
    lm.getByText('Det er en tidlig lesning av forskriften', { exact: false }),
  ).toBeVisible()
  // No triage to write first: the main action starts the correction (spec 0035, AC-2).
  await expect(
    lm.getByRole('heading', { name: 'Vurdering av meldingen' }),
  ).toHaveCount(0)
  await expect(
    lm.getByRole('button', { name: 'Start retting' }).first(),
  ).toBeVisible()
  await expect(
    lm.getByRole('heading', { name: 'Meldingen', exact: true }),
  ).toBeVisible()
  expect(await axeViolations(lp), 'axe on the leader’s page').toEqual([])
  expect(await sideways(lp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asLeader.context.close()
})

// Spec 0035 on spec 0021's AC-6, AC-7 and AC-9: a teacher reports "Ikke meldt inn" for their own
// lesson; the faglig leder hands the fix to them at 390px; the teacher finds "Rett i TSK" on I dag
// on a tablet, fixes it and sends it on; the faglig leder adds the check in TEA under "Legg til",
// closes it and shares the final report with the reporter, who reads it and nothing of the
// handling.
test('the faglig leder hands the TSK fix to the teacher, and closes the case', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`
  const today = osloDay(new Date())

  // The teacher reports it, naming themself as the one who held the lesson, on the school iPad.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: tablet,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/meld/tea`)
  await tp.getByLabel('Elevnummer').fill('40213')
  await tp.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await tp.getByLabel('Hva er feil?').selectOption({ label: 'Ikke meldt inn' })
  await tp.getByLabel('Når ble opplæringen gjennomført?').fill(dayBefore(today))
  await tp.getByRole('button', { name: /Flere detaljer/ }).click()
  await tp
    .getByLabel('Lærer som hadde opplæringen')
    .selectOption({ label: 'Tor Lærer' })
  await tp
    .getByLabel('Hvor ble feilen oppdaget?')
    .selectOption({ label: 'Ved innmelding' })
  await tp.getByRole('button', { name: 'Meld TEA-avvik' }).click()
  await expect(
    tp.getByRole('heading', { name: 'TEA-avvik TEA-1 er meldt' }),
  ).toBeVisible()

  // The faglig leder starts the correction, with the teacher who held the lesson filled in.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/saker/TEA-1`)
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'Start retting' }).first().click()
  const startDialog = page.getByRole('dialog', { name: 'Start retting' })
  await expect(
    startDialog.getByLabel(/^Hvem retter i TSK\?/).locator('option:checked'),
  ).toHaveText('Tor Lærer')
  await expect(
    startDialog.getByText(
      'Den som retter, må ha egen tilgang til TSK-registeret.',
    ),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on Start retting').toEqual([])
  await startDialog.getByRole('button', { name: 'Start retting' }).click()
  await expect(startDialog).toBeHidden()
  await expect(
    main.getByText('Rettes i TSK').filter({ visible: true }).first(),
  ).toBeVisible()

  // The teacher finds it on I dag as theirs to fix, and fixes it on the tablet.
  await open(tp, `${base}/i-dag`)
  await expect(tp.getByText('Rett i TSK.')).toBeVisible()
  await open(tp, `${base}/saker/TEA-1`)
  const tm = tp.getByRole('main')
  await expect(tm.getByText('40213')).toBeVisible()
  await tm.getByRole('button', { name: 'Skriv rettingen' }).click()
  const correction = tm.getByRole('region', { name: 'Retting i TSK' })
  await correction
    .getByLabel(/^Hva ble gjort i TSK\?/)
    .fill('Opplæringen er meldt inn.')
  await correction
    .getByLabel(/^Når ble det registrert riktig i TSK\?/)
    .fill(today)
  // The weekday under the date, so a wrong typed date shows before it is saved (issue 237).
  await expect(correction.getByText(/^Ukedag: \p{L}+\.$/u)).toBeVisible()
  await expect(
    correction.getByLabel(/^Hvem registrerte det\?/).locator('option:checked'),
  ).toHaveText('Tor Lærer')
  await correction.getByLabel(/^Elevfortegnelsen er også rettet/).check()
  expect(await axeViolations(tp), 'axe on the fix').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await correction.getByRole('button', { name: 'Lagre' }).click()
  // Registered the day after the training, within the four days: "I tide", from the server.
  await expect(correction).toContainText('I tide')
  await tm.getByRole('button', { name: 'Send til faglig leder' }).click()
  const send = tp.getByRole('dialog', { name: 'Send til faglig leder' })
  await send.getByRole('button', { name: 'Send til faglig leder' }).click()
  await expect(send).toBeHidden()

  // The faglig leder: the fix, "Legg til" for the parts the case may need, and the close.
  await open(page, `${base}/saker/TEA-1`)
  await expect(
    main.getByText('Til faglig leder').filter({ visible: true }).first(),
  ).toBeVisible()
  // The four day deadline stays after the fix, with whether it was met (issue 237).
  await expect(
    main.getByText('Holdt', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible()
  const parts = main.getByRole('region', { name: 'Legg til' })
  await expect(parts.getByRole('button')).toHaveText([
    'Årsak',
    'Varsling',
    'Kontroll i TEA',
  ])
  expect(await axeViolations(page), 'axe on Til faglig leder').toEqual([])
  await parts.getByRole('button', { name: 'Kontroll i TEA' }).click()
  const verification = main.getByRole('region', { name: 'Kontroll i TEA' })
  await expect(
    verification.getByLabel(/^Når kontrollerte du i TEA\?/),
  ).toBeFocused()
  await verification.getByLabel(/^Når kontrollerte du i TEA\?/).fill(today)
  await verification.getByRole('radio', { name: /^Riktig i TEA nå/ }).check()
  await verification.getByRole('button', { name: 'Lagre' }).click()
  await expect(verification).toContainText('Riktig i TEA nå')
  await expect(parts.getByRole('button')).toHaveText(['Årsak', 'Varsling'])
  await main.getByRole('button', { name: 'Lukk saken' }).click()
  const close = page.getByRole('dialog', { name: 'Lukk saken' })
  await close.getByRole('button', { name: 'Lukk saken' }).click()
  await expect(close).toBeHidden()

  // The final report on the closed case, shared with the reporter.
  await unfold(page, 'Sluttrapport')
  const report = main.getByRole('region', { name: 'Sluttrapport' })
  await report
    .getByLabel(/^Sluttrapport/)
    .fill('Rettet i TSK og kontrollert i TEA.')
  await report.getByLabel('Del med den som meldte nå').check()
  await report.getByRole('button', { name: 'Legg til' }).click()
  await expect(report).toContainText('Rettet i TSK og kontrollert i TEA.')
  await expect(report).toContainText('Delt med den som meldte')
  expect(await axeViolations(page), 'axe on the closed case').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asLeader.context.close()

  // The reporter reads the shared final report, never the handling, and no longer the fix.
  await open(tp, `${base}/saker/TEA-1`)
  const theirs = tp.getByRole('main')
  await expect(
    theirs.getByRole('region', { name: 'Sluttrapport' }),
  ).toContainText('Rettet i TSK og kontrollert i TEA.')
  for (const hidden of [
    'Vurdering av meldingen',
    'Årsak',
    'Retting i TSK',
    'Varsling',
    'Kontroll i TEA',
  ]) {
    await expect(
      theirs.getByRole('heading', { name: hidden, exact: true }),
    ).toHaveCount(0)
  }
  expect(await axeViolations(tp), 'axe on the reporter’s page').toEqual([])
  await asTeacher.context.close()
})

function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

// Spec 0021, AC-10 to AC-12 at 390px, on Saker (spec 0032, AC-14): a teacher reports a historic
// registration and finds it under the TEA chip; the faglig leder sees it "etterregistrert",
// never red and never with the elevnummer, in I dag and in Saker, and makes a follow up from it.
test('Saker lists a backfilled TEA deviation as etterregistrert, and a follow up is made from it', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const reporter = await data.account()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({
    schoolId: school.id,
    userId: reporter.userId,
    role: 'teacher',
    givenName: 'Rita',
    familyName: 'Melder',
  })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`
  const today = osloDay(new Date())

  // Rita reports a historic registration, ten days after the training: past its four days.
  const asReporter = await signedInContext(browser, baseURL ?? '', reporter, {
    viewport: phone,
  })
  const rp = asReporter.page
  await open(rp, `${base}/meld/tea`)
  await rp.getByLabel('Elevnummer').fill('40213')
  await rp.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await rp.getByLabel('Hva er feil?').selectOption({ label: 'Ikke meldt inn' })
  await rp
    .getByLabel('Når ble opplæringen gjennomført?')
    .fill(daysBefore(today, 10))
  // Who had the training is optional, behind "Flere detaljer" (spec 0032, AC-20).
  await rp.getByRole('button', { name: /Flere detaljer/ }).click()
  await rp
    .getByLabel('Lærer som hadde opplæringen')
    .selectOption({ label: 'Tor Lærer' })
  await rp
    .getByLabel('Hvor ble feilen oppdaget?')
    .selectOption({ label: 'Ved innmelding' })
  await rp
    .getByLabel('Registreringstype')
    .selectOption({ label: 'Historisk etterregistrering' })
  await rp.getByRole('button', { name: 'Meld TEA-avvik' }).click()
  await expect(
    rp.getByRole('heading', { name: 'TEA-avvik TEA-1 er meldt' }),
  ).toBeVisible()

  // The reporter finds it in Saker under the TEA chip, with no filter beyond Saker's own.
  await open(rp, `${base}/saker?type=tea`)
  const theirs = rp.getByRole('main')
  await expect(
    theirs.getByRole('link', { name: /^TEA-1: .*etterregistrert/ }),
  ).toBeVisible()
  await expect(theirs.getByLabel('Lærer', { exact: true })).toHaveCount(0)
  expect(await axeViolations(rp), 'axe on the reporter’s list').toEqual([])
  expect(await sideways(rp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asReporter.context.close()

  // The faglig leder: "etterregistrert" in I dag, never the elevnummer.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/i-dag`)
  const inbox = page.getByRole('main')
  // Under Senere or Neste by its stage, the countdown says so, never red (spec 0032, AC-13).
  if (await inbox.getByText('Senere', { exact: true }).count()) {
    await inbox.getByText('Senere', { exact: true }).click()
  }
  await expect(
    inbox.getByText('etterregistrert', { exact: true }).first(),
  ).toBeVisible()
  await expect(inbox.getByText('40213')).toHaveCount(0)

  // Saker shows it the same way, and the old list's address lands there (AC-23).
  await open(page, `${base}/tea-avvik`)
  await expect(page).toHaveURL(new RegExp(`${base}/saker\\?type=tea$`))
  const main = page.getByRole('main')
  await expect(
    main.getByRole('link', { name: /^TEA-1: .*etterregistrert/ }),
  ).toBeVisible()
  await expect(main.getByText('40213')).toHaveCount(0)
  expect(page.url()).not.toContain('40213')
  expect(await axeViolations(page), 'axe on the leader’s list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // "Opprett tiltak" from the case (AC-12), linked back to it.
  await open(page, `${base}/saker/TEA-1`)
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await page.getByRole('menuitem', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/meld\/tiltak\?fra=/)
  await page.getByLabel('Tittel').fill('Gå gjennom TSK-rutinen')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await openReceiptCase(page)
  await unfold(page, 'Koblede saker')
  await expect(
    page.getByRole('main').getByRole('link', { name: /TEA-1/ }),
  ).toBeVisible()
  await asLeader.context.close()
})
