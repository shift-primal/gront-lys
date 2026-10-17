import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'
import { settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }
// The reference as the address bar carries it, Ø percent encoded or not.
const meetingUrl = (n: number) => new RegExp(`/sak/M(?:Ø|%C3%98)T-${n}$`)

async function axeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

// Spec 0020, AC-1, AC-3, AC-14 and AC-15: the leader plans a meeting from "Nytt møte" at 390px
// and by keyboard, the case page shows "Tid og sted", and the participant finds it under
// "Kommende" on "Møter", where a meeting dated in the past says "Referat mangler".
test('a leader plans a meeting with a teacher, who finds it on the Møter page', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  const other = await data.account()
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
  await data.member({
    schoolId: school.id,
    userId: other.userId,
    role: 'teacher',
    givenName: 'Åse',
    familyName: 'Annen',
  })
  const base = `/s/${school.slug}`

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page

  // "Nytt møte" sits in the inbox header for a leader.
  await open(page, `${base}/innboks`)
  await page.getByRole('link', { name: 'Nytt møte' }).click()
  await page.waitForURL(`**${base}/moter/ny`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nytt møte' }),
  ).toBeVisible()
  await expect(page.getByLabel('Varighet i minutter')).toHaveValue('60')
  expect(await axeViolations(page), 'axe on the form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // Nothing filled in: the required fields say so, "Deltakere" in its own words.
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await expect(page.getByText('Velg minst én deltaker.')).toBeVisible()
  await expect(page.getByText('Fyll ut dette feltet.').first()).toBeVisible()
  expect(await axeViolations(page), 'axe on the errors').toEqual([])

  // By keyboard: the kind, a participant, the date and the time; the title fills itself in.
  await page.getByLabel('Hva slags møte?').focus()
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await page.getByLabel('Tor Lærer').focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Tor Lærer får se møtet')).toBeVisible()
  await page.getByLabel('Dato').fill('2099-03-02')
  await page.getByLabel('Klokkeslett').fill('09:30')
  await expect(page.getByLabel('Tittel')).toHaveValue('Veiledning 02.03.2099')
  await page.getByLabel('Sted eller lenke').fill('Møterom 2')
  await page.getByRole('button', { name: 'Lagre møtet' }).focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(meetingUrl(1))

  // The case page: the kind, the step and "Tid og sted".
  await expect(
    page.getByRole('heading', { level: 1, name: 'Veiledning 02.03.2099' }),
  ).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Tid og sted' })).toBeVisible()
  await expect(main.getByText('09:30')).toBeVisible()
  await expect(main.getByText('Møterom 2')).toBeVisible()
  await expect(main.getByText('Planlagt').first()).toBeVisible()
  expect(await axeViolations(page), 'axe on the case page').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // A meeting recorded after it was held, with both teachers.
  await open(page, `${base}/moter/ny`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Avklaring' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Åse Annen').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('14:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await page.waitForURL(meetingUrl(2))

  // The leader's list: the past one first, "Referat mangler" on it.
  await page.setViewportSize(desktop)
  await open(page, `${base}/moter`)
  const table = page.getByRole('table', {
    name: 'Kommende møter, det tidligste først',
  })
  await expect(table.getByRole('row')).toHaveCount(3)
  await expect(table.getByRole('row').nth(1)).toContainText('Referat mangler')
  await expect(table.getByRole('row').nth(1)).toContainText('Avklaring')
  await expect(table.getByRole('row').nth(2)).toContainText('kl. 09:30')
  await expect(page.getByRole('link', { name: 'Nytt møte' })).toBeVisible()
  expect(await axeViolations(page), 'axe on the leader list').toEqual([])
  await asLeader.context.close()

  // The teacher finds "Møter" in the menu, both meetings, as cards at 390px, and no "Nytt møte".
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/moter`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Møter' }),
  ).toBeVisible()
  await expect(
    tp.getByRole('heading', { level: 2, name: 'Kommende' }),
  ).toBeVisible()
  await expect(tp.getByRole('link', { name: 'Nytt møte' })).toHaveCount(0)
  await expect(tp.getByText('Referat mangler')).toBeVisible()
  await expect(tp.getByText('Veiledning 02.03.2099')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the teacher list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // A teacher cannot open "Nytt møte".
  await tp.goto(`${base}/moter/ny`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Nytt møte' }),
  ).toHaveCount(0)
  await asTeacher.context.close()
})

// Spec 0020, AC-3 to AC-6: "Nytt møte" fills in the agenda from the kind, the organiser edits it
// before saving, and on the case page records a decision, writes the minutes and (as a leader)
// the private note, at 390px. The participant reads the agenda, the decision and the minutes,
// may change none of them, and never sees the leader note.
test('a leader runs a meeting from its agenda to its minutes, and the leader note stays private', async ({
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

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/moter/ny`)
  await expect(
    page.getByText('Velg hva slags møte først, så fylles dagsordenen inn.'),
  ).toBeVisible()
  // The kind fills in its agenda; another kind replaces it until the organiser edits it.
  await page
    .getByLabel('Hva slags møte?')
    .selectOption({ label: 'Personalmøte' })
  await expect(page.getByLabel('Punkt 3')).toHaveValue('Eventuelt')
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await expect(page.getByLabel('Punkt 1')).toHaveValue(
    'Hvordan har det gått siden sist',
  )
  await expect(page.getByLabel('Punkt 4')).toHaveValue('Neste steg')
  await page.getByRole('button', { name: 'Fjern punkt 2' }).click()
  await page.getByLabel('Punkt 3').fill('Neste steg og ny time')
  // Edited, so a new kind leaves the agenda alone.
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Avklaring' })
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await expect(page.getByLabel('Punkt 3')).toHaveValue('Neste steg og ny time')
  expect(await axeViolations(page), 'axe on the agenda').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await page.waitForURL(meetingUrl(1))

  // "Dagsorden" as saved, then an owner for one item and a move.
  const agenda = page.getByRole('region', { name: 'Dagsorden' })
  const items = agenda.getByRole('listitem')
  await expect(items).toHaveCount(3)
  await expect(items.nth(0)).toContainText('Hvordan har det gått siden sist')
  await expect(items.nth(2)).toContainText('Neste steg og ny time')
  await agenda.getByRole('button', { name: 'Rediger' }).click()
  await agenda
    .getByLabel('Hvem tar det opp?')
    .first()
    .selectOption({ label: 'Tor Lærer' })
  await agenda.getByRole('button', { name: 'Flytt punkt 3 opp' }).click()
  await agenda.getByRole('button', { name: 'Lagre' }).click()
  await expect(items.nth(0)).toContainText('Tas opp av Tor Lærer')
  await expect(items.nth(1)).toContainText('Neste steg og ny time')

  // "Vedtak": one that needs a follow up.
  const decisions = page.getByRole('region', { name: 'Vedtak' })
  await decisions.getByLabel(/^Hva ble vedtatt/).fill('Tor kjører en time til.')
  await decisions.getByLabel('Trenger tiltak').check()
  await decisions.getByRole('button', { name: 'Legg til' }).click()
  await expect(decisions).toContainText('Tor kjører en time til.')
  await expect(
    decisions.getByRole('listitem').getByText('Trenger tiltak'),
  ).toBeVisible()

  // "Referat" and "Leders notat".
  const minutes = page.getByRole('region', { name: 'Referat' })
  await expect(minutes).toContainText('Referatet er ikke skrevet ennå.')
  await minutes.getByRole('button', { name: 'Rediger' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre', exact: true }).click()
  await expect(minutes).toContainText('Vi gikk gjennom timene.')
  const note = page.getByRole('region', { name: 'Leders notat' })
  await note.getByRole('button', { name: 'Rediger' }).click()
  await note.getByLabel(/^Notat/).fill('Følg med på speilrutinen.')
  await note.getByRole('button', { name: 'Lagre' }).click()
  await expect(note).toContainText('Følg med på speilrutinen.')
  const main = page.getByRole('main')
  await expect(main.getByText('Lagret referatet').first()).toBeVisible()
  await expect(main.getByText('Endret leders notat').first()).toBeVisible()
  expect(await axeViolations(page), 'axe on the sections').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asLeader.context.close()

  // The participant reads everything but the note, and changes nothing.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/sak/MØT-1`)
  const theirAgenda = tp.getByRole('region', { name: 'Dagsorden' })
  await expect(theirAgenda).toContainText('Tas opp av Tor Lærer')
  await expect(theirAgenda.getByRole('button')).toHaveCount(0)
  const theirDecisions = tp.getByRole('region', { name: 'Vedtak' })
  await expect(theirDecisions).toContainText('Tor kjører en time til.')
  await expect(theirDecisions.getByRole('button')).toHaveCount(0)
  await expect(tp.getByRole('region', { name: 'Referat' })).toContainText(
    'Vi gikk gjennom timene.',
  )
  await expect(tp.getByRole('region', { name: 'Leders notat' })).toHaveCount(0)
  await expect(tp.getByText('Følg med på speilrutinen.')).toHaveCount(0)
  await expect(tp.getByText('Endret leders notat')).toHaveCount(0)
  expect(await axeViolations(tp), 'axe for the participant').toEqual([])
  await asTeacher.context.close()
})

// Spec 0020, AC-7 to AC-10 at 390px: "Flytt møtet" moves the time with no reason and the date
// only with one; the meeting is marked held; "Lagre referat og lukk" with a decision still open
// saves alone and says so; "Opprett tiltak" on that decision opens "Nytt tiltak" with its text,
// links the follow up to it, and the meeting then closes.
test('a leader moves, holds and closes a meeting once its decision has a follow up', async ({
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
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/moter/ny`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await page.waitForURL(meetingUrl(1))

  // "Flytt møtet": a new time needs no reason.
  const plan = page.getByRole('region', { name: 'Tid og sted' })
  await plan.getByRole('button', { name: 'Flytt møtet' }).click()
  const dialog = page.getByRole('dialog', { name: 'Flytt møtet' })
  await dialog.getByLabel('Klokkeslett').fill('11:15')
  await expect(dialog.getByLabel(/^Hvorfor flyttes møtet/)).toHaveCount(0)
  expect(await axeViolations(page), 'axe on "Flytt møtet"').toEqual([])
  await dialog.getByRole('button', { name: 'Lagre' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(plan).toContainText('11:15')
  // A new date asks why.
  await plan.getByRole('button', { name: 'Flytt møtet' }).click()
  await dialog.getByLabel('Dato').fill('2020-05-05')
  await dialog.getByRole('button', { name: 'Lagre' }).click()
  await expect(dialog.getByText('Fyll ut dette feltet.')).toBeVisible()
  await dialog.getByLabel(/^Hvorfor flyttes møtet/).fill('Sykdom')
  await dialog.getByRole('button', { name: 'Lagre' }).click()
  await expect(dialog).toHaveCount(0)

  // Held, then a decision that needs a follow up.
  await page.getByRole('button', { name: 'Marker som gjennomført' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Marker som gjennomført' })
    .click()
  await expect(
    page.getByText('Gjennomført, referat skrives').first(),
  ).toBeVisible()
  const decisions = page.getByRole('region', { name: 'Vedtak' })
  await decisions.getByLabel(/^Hva ble vedtatt/).fill('Tor kjører en time til.')
  await decisions.getByLabel('Trenger tiltak').check()
  await decisions.getByRole('button', { name: 'Legg til' }).click()
  await expect(decisions).toContainText('Tor kjører en time til.')

  // "Lagre referat og lukk" with the decision open: saved, still open, and it says why.
  const minutes = page.getByRole('region', { name: 'Referat' })
  await minutes.getByRole('button', { name: 'Rediger' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre referat og lukk' }).click()
  await expect(minutes).toContainText('Vi gikk gjennom timene.')
  await expect(
    page.getByText('Opprett tiltak for 1 vedtak før møtet lukkes.').first(),
  ).toBeVisible()
  await expect(
    page.getByText('Gjennomført, referat skrives').first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe with an open decision').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // "Opprett tiltak" on the decision: its text is the description.
  await decisions.getByRole('link', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/tiltak\/ny\?/)
  await expect(page.getByLabel('Beskrivelse')).toHaveValue(
    'Tor kjører en time til.',
  )
  await page.getByLabel('Tittel').fill('En time til med Tor')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/sak\/TIL-1$/)

  // Back on the meeting the decision names its follow up, and the meeting closes.
  await open(page, `${base}/sak/MØT-1`)
  await expect(decisions).toContainText('Tiltak opprettet')
  await expect(decisions.getByRole('link', { name: 'TIL-1' })).toBeVisible()
  await page.getByRole('button', { name: 'Lukk saken' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Lukk saken' })
    .click()
  await expect(page.getByText('Lukket').first()).toBeVisible()
  expect(await axeViolations(page), 'axe on the closed meeting').toEqual([])
  await asLeader.context.close()
})

// Spec 0020, AC-11 and AC-12 at 390px: the participant finds the planned meeting under "Invitert
// til møte", the organiser under "Planlagt"; once the leader saves the minutes and closes, the
// participant is asked under "Bekreft referat", confirms on the closed meeting, reads "Lest" on
// "Lest av", and the inbox stops asking.
test('a participant is invited, then confirms reading the minutes of the closed meeting', async ({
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
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/moter/ny`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await page.waitForURL(meetingUrl(1))
  // Nothing to read yet: the participant has not read anything.
  const leaderReceipts = page.getByRole('region', { name: 'Lest av' })
  await expect(leaderReceipts).toContainText('Referatet er ikke skrevet ennå.')
  await expect(leaderReceipts).toContainText('Tor Lærer')
  await expect(leaderReceipts).toContainText('Ikke lest')
  await expect(leaderReceipts.getByRole('button')).toHaveCount(0)

  // The organiser's own planned meeting is theirs to open, never to "Vurder"; dated in the
  // past, it waits as "Referat mangler".
  await open(page, `${base}/innboks`)
  await expect(page.getByRole('link', { name: /^Åpne:/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Vurder:/ })).toHaveCount(0)
  await expect(page.getByText('Du har planlagt møtet 4. mai')).toBeVisible()

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/innboks`)
  await expect(
    tp.getByRole('heading', { level: 2, name: /^Invitert til møte/ }),
  ).toBeVisible()
  await expect(tp.getByText('Du er invitert til møtet 4. mai')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the invited inbox').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The leader writes the minutes and closes in one save.
  await open(page, `${base}/sak/MØT-1`)
  const minutes = page.getByRole('region', { name: 'Referat' })
  await minutes.getByRole('button', { name: 'Rediger' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre referat og lukk' }).click()
  await expect(page.getByText('Lukket').first()).toBeVisible()
  await expect(leaderReceipts).toContainText('0 av 1 har lest referatet.')
  await asLeader.context.close()

  // The participant is asked to confirm, and confirms on the closed meeting.
  await open(tp, `${base}/innboks`)
  await expect(
    tp.getByRole('heading', { level: 2, name: /^Bekreft referat/ }),
  ).toBeVisible()
  await expect(tp.getByText('Bekreft at du har lest referatet.')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the receipt inbox').toEqual([])
  await tp.getByRole('link', { name: /^Bekreft:/ }).click()
  await tp.waitForURL(meetingUrl(1))
  const receipts = tp.getByRole('region', { name: 'Lest av' })
  await expect(receipts).toContainText('Ikke lest')
  expect(await axeViolations(tp), 'axe on "Lest av"').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  const confirm = receipts.getByRole('button', {
    name: 'Jeg har lest referatet',
  })
  await confirm.focus()
  await tp.keyboard.press('Enter')
  await expect(receipts).toContainText('1 av 1 har lest referatet.')
  // The receipt's time is `case_event.created_at`, the database's clock, and the page words it
  // against the server's `now`: across Oslo midnight the two fall on different days, so either
  // day is right here.
  await expect(receipts).toContainText(/Lest i (dag|går) kl\. \d\d\.\d\d/)
  await expect(confirm).toHaveCount(0)
  await expect(
    tp.getByText('Bekreftet at referatet er lest (versjon 1).').first(),
  ).toBeVisible()
  await open(tp, `${base}/innboks`)
  await expect(
    tp.getByRole('heading', { level: 2, name: /^Bekreft referat/ }),
  ).toHaveCount(0)
  await asTeacher.context.close()
})
