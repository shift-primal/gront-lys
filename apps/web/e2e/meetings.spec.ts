import AxeBuilder from '@axe-core/playwright'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import type { Page } from '@playwright/test'
import {
  expect,
  open,
  openReceiptCase,
  signedInContext,
  test,
  unfold,
  unfoldAll,
} from './support/fixtures'
import { holdToasts, settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }
// The reference as the address bar carries it, Ø percent encoded or not.
const meetingUrl = (n: number) =>
  new RegExp(`/saker/M(?:Ø|%C3%98)T-${n}(?:\\?fra=[a-z-]+)?$`)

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

  // "Nytt møte" opens from Meld, on its own address (spec 0032, AC-19).
  await open(page, `${base}/meld/mote`)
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
  await page.getByRole('button', { name: /Flere detaljer/ }).click()
  await page.getByLabel('Sted eller lenke').fill('Møterom 2')
  await page.getByRole('button', { name: 'Lagre møtet' }).focus()
  await page.keyboard.press('Enter')
  await openReceiptCase(page)

  // The case page: the kind, the step and "Tid og sted".
  await expect(
    page.getByRole('heading', { level: 1, name: 'Veiledning 02.03.2099' }),
  ).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Tid og sted' })).toBeVisible()
  await expect(main.getByText('09:30')).toBeVisible()
  await expect(main.getByText('Møterom 2')).toBeVisible()
  await expect(
    main.getByText('Planlagt').filter({ visible: true }).first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the case page').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // A meeting recorded after it was held, with both teachers.
  await open(page, `${base}/meld/mote`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Avklaring' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Åse Annen').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('14:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await openReceiptCase(page)

  // The leader's list: the past one first, "Referat mangler" on it.
  await page.setViewportSize(desktop)
  await open(page, `${base}/moter`)
  const rows = page
    .getByRole('region', { name: 'Kommende' })
    .getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('referat mangler')
  await expect(rows.nth(0)).toContainText('Avklaring')
  await expect(rows.nth(1)).toContainText('kl. 09:30')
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
  await expect(
    tp.getByText('referat mangler').filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(tp.getByText('Veiledning 02.03.2099')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the teacher list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // A teacher cannot open "Nytt møte".
  await tp.goto(`${base}/meld/mote`)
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
  await open(page, `${base}/meld/mote`)
  // The agenda is optional, so it waits behind "Flere detaljer" (spec 0032, AC-20).
  await page.getByRole('button', { name: /Flere detaljer/ }).click()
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
  await openReceiptCase(page)

  // "Dagsorden" as saved, then an owner for one item and a move.
  for (const name of ['Dagsorden', 'Vedtak', 'Referat', 'Leders notat']) {
    await unfold(page, name)
  }
  const agenda = page.getByRole('region', { name: 'Dagsorden' })
  const items = agenda.getByRole('listitem')
  await expect(items).toHaveCount(3)
  await expect(items.nth(0)).toContainText('Hvordan har det gått siden sist')
  await expect(items.nth(2)).toContainText('Neste steg og ny time')
  await agenda.getByRole('button', { name: 'Endre' }).click()
  await agenda
    .getByLabel('Hvem tar det opp?')
    .first()
    .selectOption({ label: 'Tor Lærer' })
  await agenda.getByRole('button', { name: 'Flytt punkt 3 opp' }).click()
  // The moved item keeps focus on its own "opp" button, now named for its new place (issue 129).
  await expect(
    agenda.getByRole('button', { name: 'Flytt punkt 2 opp' }),
  ).toBeFocused()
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
  await minutes.getByRole('button', { name: 'Endre' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre', exact: true }).click()
  await expect(minutes).toContainText('Vi gikk gjennom timene.')
  const note = page.getByRole('region', { name: 'Leders notat' })
  await note.getByRole('button', { name: 'Endre' }).click()
  await note.getByLabel(/^Notat/).fill('Følg med på speilrutinen.')
  await note.getByRole('button', { name: 'Lagre' }).click()
  await expect(note).toContainText('Følg med på speilrutinen.')
  const main = page.getByRole('main')
  await unfold(page, 'Historikk')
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
  await open(tp, `${base}/saker/MØT-1`)
  for (const name of ['Dagsorden', 'Vedtak', 'Referat']) await unfold(tp, name)
  // Only each fold's own toggle: nothing to change.
  const theirAgenda = tp.getByRole('region', { name: 'Dagsorden' })
  await expect(theirAgenda).toContainText('Tas opp av Tor Lærer')
  await expect(theirAgenda.getByRole('button')).toHaveCount(1)
  const theirDecisions = tp.getByRole('region', { name: 'Vedtak' })
  await expect(theirDecisions).toContainText('Tor kjører en time til.')
  await expect(theirDecisions.getByRole('button')).toHaveCount(1)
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
  await open(page, `${base}/meld/mote`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await openReceiptCase(page)
  for (const name of ['Tid og sted', 'Vedtak', 'Referat']) {
    await unfold(page, name)
  }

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
    page
      .getByText('Gjennomført, referat skrives')
      .filter({ visible: true })
      .first(),
  ).toBeVisible()
  const decisions = page.getByRole('region', { name: 'Vedtak' })
  await decisions.getByLabel(/^Hva ble vedtatt/).fill('Tor kjører en time til.')
  await decisions.getByLabel('Trenger tiltak').check()
  await decisions.getByRole('button', { name: 'Legg til' }).click()
  await expect(decisions).toContainText('Tor kjører en time til.')

  // "Lagre referat og lukk" with the decision open: saved, still open, and it says why.
  const minutes = page.getByRole('region', { name: 'Referat' })
  await minutes.getByRole('button', { name: 'Endre' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre referat og lukk' }).click()
  // "Lagret" shows once the section is back in reading after its second reload; the text alone can
  // show a moment before, and the body's fade in would then start while axe reads the page.
  await expect(minutes.getByText('Lagret', { exact: true })).toBeVisible()
  await expect(minutes).toContainText('Vi gikk gjennom timene.')
  await expect(
    page.getByText('Opprett tiltak for 1 vedtak før møtet lukkes.').first(),
  ).toBeVisible()
  await expect(
    page
      .getByText('Gjennomført, referat skrives')
      .filter({ visible: true })
      .first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe with an open decision').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // "Opprett tiltak" on the decision: its text is the description.
  await decisions.getByRole('link', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/meld\/tiltak\?/)
  await expect(page.getByLabel('Beskrivelse')).toHaveValue(
    'Tor kjører en time til.',
  )
  await page.getByLabel('Tittel').fill('En time til med Tor')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await openReceiptCase(page)

  // Back on the meeting the decision names its follow up, and the meeting closes.
  await open(page, `${base}/saker/MØT-1`)
  await unfold(page, 'Vedtak')
  await expect(decisions).toContainText('Tiltak opprettet')
  await expect(decisions.getByRole('link', { name: 'TIL-1' })).toBeVisible()
  await page.getByRole('button', { name: 'Lukk saken' }).click()
  const closeDialog = page.getByRole('dialog', { name: 'Lukk saken' })
  await closeDialog.getByRole('button', { name: 'Lukk saken' }).click()
  // "Lukket" can match before the move is done (the route line names that step too), so the
  // dialog must be gone first, or it fades out while axe reads the page.
  await expect(closeDialog).toHaveCount(0)
  await expect(
    page.getByText('Lukket').filter({ visible: true }).first(),
  ).toBeVisible()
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
  await open(page, `${base}/meld/mote`)
  await page.getByLabel('Hva slags møte?').selectOption({ label: 'Veiledning' })
  await page.getByLabel('Tor Lærer').check()
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await page.getByRole('button', { name: 'Lagre møtet' }).click()
  await openReceiptCase(page)
  // Nothing to read yet: the participant has not read anything.
  await unfold(page, 'Lest av')
  const leaderReceipts = page.getByRole('region', { name: 'Lest av' })
  await expect(leaderReceipts).toContainText('Referatet er ikke skrevet ennå.')
  await expect(leaderReceipts).toContainText('Tor Lærer')
  await expect(leaderReceipts).toContainText('Ikke lest')
  // Only the fold's own toggle.
  await expect(leaderReceipts.getByRole('button')).toHaveCount(1)

  // The organiser's own planned meeting is theirs, never to assess; dated in the past, it waits
  // in Neste as "referat mangler" (spec 0032, AC-13).
  await open(page, `${base}/i-dag`)
  const own = page.getByRole('region', { name: 'Neste' })
  await expect(own.getByText('Du har planlagt møtet 4. mai')).toBeVisible()
  await expect(own.getByText('referat mangler').first()).toBeVisible()
  await expect(page.getByText(/Venter på din vurdering/)).toHaveCount(0)

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/i-dag`)
  await tp.getByText('Senere', { exact: true }).click()
  await expect(tp.getByText('Du er invitert til møtet 4. mai')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the invited inbox').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The leader writes the minutes and closes in one save.
  await open(page, `${base}/saker/MØT-1`)
  await unfold(page, 'Referat')
  await unfold(page, 'Lest av')
  const minutes = page.getByRole('region', { name: 'Referat' })
  await minutes.getByRole('button', { name: 'Endre' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom timene.')
  await minutes.getByRole('button', { name: 'Lagre referat og lukk' }).click()
  await expect(
    page.getByText('Lukket').filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(leaderReceipts).toContainText('0 av 1 har lest referatet.')
  await asLeader.context.close()

  // The participant is asked to confirm, and confirms on the closed meeting.
  await open(tp, `${base}/i-dag`)
  const neste = tp.getByRole('region', { name: 'Neste' })
  await expect(neste).toContainText('Bekreft at du har lest referatet.')
  expect(await axeViolations(tp), 'axe on the receipt inbox').toEqual([])
  await neste.getByRole('link', { name: /^MØT-1:/ }).click()
  await tp.waitForURL(meetingUrl(1))
  await unfold(tp, 'Lest av')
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
  // The button is gone, so focus is on the "Lest av" block, not lost (issue 129).
  await expect(receipts).toBeFocused()
  await unfold(tp, 'Historikk')
  await expect(
    tp.getByText('Bekreftet at referatet er lest (versjon 1).').first(),
  ).toBeVisible()
  await open(tp, `${base}/i-dag`)
  await expect(tp.getByText('Bekreft at du har lest referatet.')).toHaveCount(0)
  await asTeacher.context.close()
})

// Spec 0020, AC-13 and AC-14 at 390px: a teacher reports a deviation that concerns a colleague;
// the leader takes it up in a meeting with "Ta opp i møte" by keyboard, prefilled with the kind,
// the class and the colleague ("<Navn> får se møtet"); both cases show the link in "Koblede saker"
// by type; the leader closes the meeting and finds it under "Tidligere" with "Lest av", filters
// by "Status" and "Deltaker" in the URL, and the reporter, who is not on the meeting, never sees it.
test('a leader takes a deviation up in a meeting and finds it under "Tidligere"', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const reporter = await data.account()
  const colleague = await data.account()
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
    givenName: 'Åse',
    familyName: 'Annen',
  })
  await data.member({
    schoolId: school.id,
    userId: colleague.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`

  const asReporter = await signedInContext(browser, baseURL ?? '', reporter, {
    viewport: phone,
  })
  const rp = asReporter.page
  await open(rp, `${base}/meld/avvik`)
  await rp
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await rp.getByLabel('Kort tittel').fill('Bremset sent')
  await rp.getByRole('button', { name: /Flere detaljer/ }).click()
  await rp
    .getByLabel('Gjelder det en lærer?')
    .selectOption({ label: 'Tor Lærer' })
  await rp.getByLabel('Hva skjedde?').fill('Elev E-4821 bremset for sent.')
  await rp.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(rp)
  // The reporter leads nothing, so cannot take it up in a meeting.
  await expect(rp.getByRole('link', { name: 'Ta opp i møte' })).toHaveCount(0)

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/saker/AVV-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(page)
  await unfold(page, 'Personer')
  const people = page.getByRole('region', { name: 'Personer' })
  await people.getByRole('button', { name: 'Legg til som berørt' }).click()
  const confirm = page.getByRole('dialog', { name: 'Legg til som berørt' })
  await confirm.getByRole('button', { name: 'Legg til som berørt' }).click()
  await expect(confirm).toBeHidden()
  await expect(people).toContainText('Tor Lærer · Berørt lærer')

  // "Ta opp i møte", by keyboard, opens "Nytt møte" filled in from the deviation.
  const escalate = page.getByRole('link', { name: 'Ta opp i møte' }).first()
  await escalate.focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(`**${base}/meld/mote?fra=*`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nytt møte' }),
  ).toBeVisible()
  await expect(page.getByText('Tas opp fra AVV-1: Bremset sent')).toBeVisible()
  await expect(page.getByLabel('Hva slags møte?')).toHaveValue(
    'escalated_deviation',
  )
  await expect(page.getByRole('checkbox', { name: 'Tor Lærer' })).toBeChecked()
  await expect(page.getByText('Tor Lærer får se møtet')).toBeVisible()
  await expect(page.getByText('Avviket forblir skjult')).toHaveCount(0)
  expect(await axeViolations(page), 'axe on the prefilled form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await page.getByLabel('Dato').fill('2020-05-04')
  await page.getByLabel('Klokkeslett').fill('10:00')
  await expect(page.getByLabel('Tittel')).toHaveValue(
    'Avvik tatt opp i møte 04.05.2020',
  )
  await page.getByRole('button', { name: 'Lagre møtet' }).focus()
  await page.keyboard.press('Enter')
  await openReceiptCase(page)
  await unfold(page, 'Koblede saker')
  await unfold(page, 'Referat')

  // "Koblede saker" groups by type: the deviation it came from, under "Avvik".
  const linked = page.getByRole('region', { name: 'Koblede saker' })
  await expect(linked.getByRole('heading', { name: 'Avvik' })).toBeVisible()
  await expect(linked.getByRole('link', { name: 'AVV-1' })).toBeVisible()
  await expect(linked).toContainText('Laget fra')
  await expect(page.getByRole('main')).toContainText('Laget fra AVV-1')
  expect(await axeViolations(page), 'axe on the meeting').toEqual([])

  // Minutes and close in one save.
  const minutes = page.getByRole('region', { name: 'Referat' })
  await minutes.getByRole('button', { name: 'Endre' }).click()
  await minutes.getByLabel(/^Sammendrag/).fill('Vi gikk gjennom bremsingen.')
  await minutes.getByRole('button', { name: 'Lagre referat og lukk' }).click()
  // Saved and closed: the form is gone, and the route has no step left to move to.
  await expect(
    minutes.getByRole('button', { name: 'Lagre referat og lukk' }),
  ).toHaveCount(0)
  await expect(minutes).toContainText('Vi gikk gjennom bremsingen.')

  // The deviation lists the meeting under "Møter", and its line names it as a meeting.
  await linked.getByRole('link', { name: 'AVV-1' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/saker/AVV-1$`))
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bremset sent' }),
  ).toBeVisible()
  await unfold(page, 'Koblede saker')
  const madeHere = page.getByRole('region', { name: 'Koblede saker' })
  await expect(madeHere.getByRole('heading', { name: 'Møter' })).toBeVisible()
  await expect(madeHere.getByRole('link', { name: 'MØT-1' })).toBeVisible()
  await expect(madeHere).toContainText('Laget herfra')
  await expect(madeHere).toContainText('Status: Lukket')
  await expect(page.getByRole('main')).toContainText('Møte MØT-1 laget herfra')
  expect(await axeViolations(page), 'axe on the deviation').toEqual([])

  // "Møter": nothing upcoming, so the way on is "Tidligere".
  await open(page, `${base}/moter`)
  await expect(
    page.getByRole('heading', { level: 2, name: 'Kommende', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Ingen kommende møter')).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Kommende', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  expect(await axeViolations(page), 'axe on the empty tab').toEqual([])
  await page
    .getByRole('navigation', { name: 'Kommende og tidligere møter' })
    .getByRole('link', { name: 'Tidligere' })
    .click()
  await page.waitForURL(`**${base}/moter?fane=tidligere`)
  // Rows, with when, the kind and "Lest av" (spec 0032, AC-15).
  const past = page.getByRole('region', { name: 'Tidligere' })
  await expect(past.getByRole('listitem')).toHaveCount(1)
  await expect(past).toContainText('Avvik tatt opp i møte')
  await expect(past).toContainText('lukket')
  await expect(past).toContainText('0 av 1')
  expect(await axeViolations(page), 'axe on "Tidligere"').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // "Status" in the Filtrer sheet, in the URL; then reset, keeping the tab.
  const filter = async (label: string, option: string) => {
    await page.getByRole('button', { name: /^Filtrer/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filtrer møter' })
    await sheet.getByLabel(label).selectOption({ label: option })
    await expect(sheet.getByLabel(label).locator('option:checked')).toHaveText(
      option,
    )
    await sheet.getByRole('button', { name: 'Vis møter' }).click()
    await expect(sheet).toBeHidden()
  }
  await filter('Status', 'Avlyst')
  await page.waitForURL(`**${base}/moter?fane=tidligere&status=cancelled`)
  await expect(page.getByText('Ingen møter passer filteret.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the empty filter').toEqual([])
  await page.getByRole('link', { name: 'Nullstill filter' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/moter\\?fane=tidligere$`))
  // The list is back before the sheet opens again, so its draft starts from the reset.
  await expect(past.getByRole('listitem')).toHaveCount(1)
  // "Deltaker": the organiser takes part, a teacher on it too.
  await filter('Deltaker', 'Meg')
  await expect(page).toHaveURL(
    new RegExp(`${base}/moter\\?fane=tidligere&deltaker=meg$`),
  )
  await expect(past.getByRole('listitem')).toHaveCount(1)
  await filter('Deltaker', 'Åse Annen')
  await expect(page.getByText('Ingen møter passer filteret.')).toBeVisible()
  // The tab carries "Deltaker" back to "Kommende".
  await page.getByRole('link', { name: 'Kommende', exact: true }).click()
  await expect(page).toHaveURL(/\/moter\?deltaker=/)
  await asLeader.context.close()

  // The colleague, a participant, sees the meeting and its count; the reporter sees no meeting.
  const asColleague = await signedInContext(browser, baseURL ?? '', colleague, {
    viewport: phone,
  })
  const cp = asColleague.page
  await open(cp, `${base}/moter?fane=tidligere`)
  await expect(cp.getByText('0 av 1')).toBeVisible()
  expect(await axeViolations(cp), 'axe for the participant').toEqual([])
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asColleague.context.close()

  // With no meeting at all, the words fit either tab (#129).
  await open(rp, `${base}/moter?fane=tidligere`)
  await expect(
    rp.getByRole('heading', { name: 'Ingen møter ennå' }),
  ).toBeVisible()
  await expect(rp.getByText('Du er ikke med på noen møter ennå.')).toBeVisible()
  // One who may not plan a meeting gets a way on, as a link, not a second button (spec 0005,
  // AC-9; polish of 2026-10-23).
  const onward = rp.getByRole('main').getByRole('link', { name: 'Til I dag' })
  await expect(onward).toHaveAttribute('href', `${base}/i-dag`)
  await expect(
    rp.getByRole('main').getByRole('button', { name: 'Nytt møte' }),
  ).toHaveCount(0)
  await open(rp, `${base}/saker/AVV-1`)
  await unfold(rp, 'Koblede saker')
  await expect(rp.getByRole('region', { name: 'Koblede saker' })).toContainText(
    'Ingen koblede saker.',
  )
  await expect(rp.getByRole('main')).not.toContainText('MØT-1')
  await asReporter.context.close()
})

// "Vis flere" on a filtered list (spec 0020, AC-14, issue 161): the next page goes on from the
// last date shown with the same filter, so it adds only staff meetings.
test('"Vis flere" on a filtered Møter list adds the next page with the same filter', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  const today = osloDay(new Date())
  // MØT-1 to MØT-51 are staff meetings a day apart; MØT-52 is guidance on the day of the last.
  for (let n = 1; n <= 51; n++) {
    await data.meeting({
      schoolId: school.id,
      title: `Personalmøte ${n}`,
      ownerMemberId: leaderId,
      dueOn: addDays(today, n),
      category: 'all_staff',
    })
  }
  await data.meeting({
    schoolId: school.id,
    title: 'Veiledning med Tor',
    ownerMemberId: leaderId,
    dueOn: addDays(today, 51),
    category: 'guidance',
  })

  const { page, context } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
    { viewport: desktop },
  )
  await open(page, `/s/${school.slug}/moter?category=all_staff`)
  const table = page.getByRole('region', { name: 'Kommende' })
  const rows = table.getByRole('listitem')
  // The first 50.
  await expect(rows).toHaveCount(50)
  await expect(rows.nth(0)).toContainText('Personalmøte 1')
  await page.getByRole('button', { name: 'Vis flere' }).click()
  await expect(rows).toHaveCount(51)
  await expect(rows.last()).toContainText('Personalmøte 51')
  await expect(table).not.toContainText('Veiledning med Tor')
  await expect(page.getByRole('button', { name: 'Vis flere' })).toHaveCount(0)
  await context.close()
})
