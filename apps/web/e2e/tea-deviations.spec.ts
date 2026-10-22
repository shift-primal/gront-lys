import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'
import { holdToasts, settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }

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
// the title without the elevnummer, the four day chip, the deadline's help text and the triage.
test('a teacher reports a TEA deviation, and the faglig leder sees it at triage', async ({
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
  // The form opens on its own address (the Meld chooser leads to it from spec 0032's M2).
  await open(page, `${base}/tea-avvik/ny`)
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

  // The receipt, with focus on its heading.
  const receipt = page.getByRole('heading', {
    level: 1,
    name: 'Takk, TEA-avviket er meldt.',
  })
  await expect(receipt).toBeVisible()
  await expect(receipt).toBeFocused()
  await expect(page.getByText('Referanse: TEA-1')).toBeVisible()
  await expect(page.getByText('Faglig leder følger det opp.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the receipt').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The reporter's case page: their report with the elevnummer, nothing of the handling.
  await page.getByRole('link', { name: 'Åpne TEA-1' }).click()
  await page.waitForURL(`**${base}/sak/TEA-1`)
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
  await open(lp, `${base}/sak/TEA-1`)
  const lm = lp.getByRole('main')
  await expect(lm.getByText('3 dager igjen')).toBeVisible()
  await expect(lm.getByText('Beregnet fra opplæringsdatoen')).toBeVisible()
  await expect(
    lm.getByText('Det er en tidlig lesning av forskriften', { exact: false }),
  ).toBeVisible()
  await expect(
    lm.getByRole('heading', { name: 'Vurdering av meldingen' }),
  ).toBeVisible()
  await expect(
    lm.getByRole('heading', { name: 'Meldingen', exact: true }),
  ).toBeVisible()
  expect(await axeViolations(lp), 'axe on the leader’s page').toEqual([])
  expect(await sideways(lp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asLeader.context.close()
})

// Spec 0021, AC-4, AC-6, AC-7, AC-9: the faglig leder works a TEA deviation one step at a time
// at 390px, each step's section saved before its move, the correction's late flag computed by
// the server, the check in TEA, and the final report shared with the reporter, who reads it and
// nothing of the handling.
test('the faglig leder works a TEA deviation to its final report', async ({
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

  // The teacher reports it.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/tea-avvik/ny`)
  await tp.getByLabel('Elevnummer').fill('40213')
  await tp.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await tp.getByLabel('Hva er feil?').selectOption({ label: 'Ikke meldt inn' })
  await tp.getByLabel('Når ble opplæringen gjennomført?').fill(dayBefore(today))
  await tp
    .getByLabel('Hvor ble feilen oppdaget?')
    .selectOption({ label: 'Ved innmelding' })
  await tp.getByRole('button', { name: 'Meld TEA-avvik' }).click()
  await expect(tp.getByText('Referanse: TEA-1')).toBeVisible()

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/sak/TEA-1`)
  const main = page.getByRole('main')
  const move = async (name: string) => {
    await main.getByRole('button', { name }).click()
    const dialog = page.getByRole('dialog', { name })
    await dialog.getByRole('button', { name }).click()
    await expect(dialog).toBeHidden()
  }
  const edit = async (name: string) => {
    const region = main.getByRole('region', { name })
    await region.getByRole('button', { name: 'Rediger' }).click()
    return region
  }

  const triage = await edit('Vurdering av meldingen')
  await triage
    .getByLabel(/^Er dette en TEA-feil\?/)
    .selectOption({ label: 'Ja, det er en TEA-feil' })
  await triage
    .getByRole('textbox', { name: /^Vurdering/ })
    .fill('Gjelder innmelding i TSK.')
  await triage.getByRole('button', { name: 'Lagre' }).click()
  await expect(triage).toContainText('Gjelder innmelding i TSK.')
  await move('Start undersøkelsen')

  const investigation = await edit('Undersøkelse')
  await investigation
    .getByLabel(/^Årsak/)
    .selectOption({ label: 'Menneskelig feil' })
  await investigation
    .getByLabel(/^Hva viste undersøkelsen\?/)
    .fill('Timen ble glemt etter kjøringen.')
  expect(await axeViolations(page), 'axe on the investigation').toEqual([])
  await investigation.getByRole('button', { name: 'Lagre' }).click()
  await expect(investigation).toContainText('Timen ble glemt etter kjøringen.')
  await move('Gå til retting i TSK')

  const correction = await edit('Retting i TSK')
  await correction
    .getByLabel(/^Hva ble gjort i TSK\?/)
    .fill('Opplæringen er meldt inn.')
  await correction
    .getByLabel(/^Når ble det registrert riktig i TSK\?/)
    .fill(today)
  await correction.getByRole('button', { name: 'Lagre' }).click()
  // Registered the day after the training, within the four days: "I tide", from the server.
  await expect(correction).toContainText('I tide')
  await move('Gå til varsling')

  const notification = await edit('Varsling')
  await notification
    .getByRole('radio', { name: /^Ikke meldepliktig etter min vurdering/ })
    .check()
  await notification
    .getByLabel(/^Hvorfor er det ikke meldepliktig\?/)
    .fill('Rettet innen fristen.')
  expect(await axeViolations(page), 'axe on the notification').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await notification.getByRole('button', { name: 'Lagre' }).click()
  await expect(notification).toContainText('Rettet innen fristen.')
  await move('Send til kontroll i TEA')

  const verification = await edit('Kontroll i TEA')
  await verification.getByLabel(/^Når kontrollerte du i TEA\?/).fill(today)
  await verification.getByRole('radio', { name: /^Riktig i TEA nå/ }).check()
  expect(await axeViolations(page), 'axe on the verification').toEqual([])
  await verification.getByRole('button', { name: 'Lagre' }).click()
  await expect(verification).toContainText('Riktig i TEA nå')
  await move('Lukk saken')

  // The final report on the closed case, shared with the reporter.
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

  // The reporter reads the shared final report, never the handling.
  await open(tp, `${base}/sak/TEA-1`)
  const theirs = tp.getByRole('main')
  await expect(
    theirs.getByRole('region', { name: 'Sluttrapport' }),
  ).toContainText('Rettet i TSK og kontrollert i TEA.')
  for (const hidden of [
    'Vurdering av meldingen',
    'Undersøkelse',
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

// Spec 0021, AC-10 to AC-12 at 390px: a teacher reports a historic registration and finds it in
// "TEA-avvik" with their own elevnummer and none of the leader filters; the faglig leder sees
// "Etterregistrering" in the inbox and on the list, filters by teacher and by the found date with
// no elevnummer in the URL, and makes a follow up from the case.
test('"TEA-avvik" lists TEA deviations, with the leader filters for the faglig leder only', async ({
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
  const teacherId = await data.member({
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
  await open(rp, `${base}/tea-avvik/ny`)
  await rp.getByLabel('Elevnummer').fill('40213')
  await rp.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await rp.getByLabel('Hva er feil?').selectOption({ label: 'Ikke meldt inn' })
  await rp
    .getByLabel('Når ble opplæringen gjennomført?')
    .fill(daysBefore(today, 10))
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
  await expect(rp.getByText('Referanse: TEA-1')).toBeVisible()

  // The reporter's list: their own report with its elevnummer, no leader filters.
  await open(rp, `${base}/tea-avvik`)
  const theirs = rp.getByRole('main')
  await expect(
    theirs.getByRole('heading', { level: 1, name: 'TEA-avvik' }),
  ).toBeVisible()
  await expect(theirs.getByRole('link', { name: 'TEA-1' })).toBeVisible()
  await expect(theirs.getByText('40213')).toBeVisible()
  await expect(theirs.getByText('Etterregistrering')).toBeVisible()
  await expect(theirs.getByLabel('Lærer', { exact: true })).toHaveCount(0)
  await expect(theirs.getByLabel('Oppdaget fra')).toHaveCount(0)
  expect(await axeViolations(rp), 'axe on the reporter’s list').toEqual([])
  expect(await sideways(rp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asReporter.context.close()

  // The faglig leder: "Etterregistrering" in the inbox, never the elevnummer.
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

  // The list, with the leader filters.
  await open(page, `${base}/tea-avvik`)
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'TEA-1' })).toBeVisible()
  await expect(main.getByText('40213')).toBeVisible()
  await expect(main.getByText('Etterregistrering')).toBeVisible()
  expect(await axeViolations(page), 'axe on the leader’s list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  await main
    .getByLabel('Lærer', { exact: true })
    .selectOption({ label: 'Tor Lærer' })
  await page.waitForURL(new RegExp(`laerer=${teacherId}`))
  await expect(main.getByRole('link', { name: 'TEA-1' })).toBeVisible()

  // Found no later than yesterday: nothing, since it was found today.
  await main.getByLabel('Oppdaget til').fill(daysBefore(today, 1))
  await page.waitForURL(/oppdaget_til=/)
  await expect(main.getByText('Ingen TEA-avvik passer filteret.')).toBeVisible()
  expect(page.url()).not.toContain('40213')
  expect(await axeViolations(page), 'axe on the empty filter').toEqual([])

  // "Opprett tiltak" from the case (AC-12), linked back to it.
  await open(page, `${base}/sak/TEA-1`)
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await page.getByRole('menuitem', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/tiltak\/ny\?fra=/)
  await page.getByLabel('Tittel').fill('Gå gjennom TSK-rutinen')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/sak\/TIL-1$/)
  await expect(
    page.getByRole('main').getByRole('link', { name: /TEA-1/ }),
  ).toBeVisible()
  await asLeader.context.close()
})
