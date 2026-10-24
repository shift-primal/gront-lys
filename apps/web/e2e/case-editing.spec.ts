import AxeBuilder from '@axe-core/playwright'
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

async function report(page: Page, base: string, title: string) {
  await open(page, `${base}/meld/avvik`)
  await page
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await page.getByLabel('Kort tittel').fill(title)
  await page.getByLabel('Hva skjedde?').fill('Elev E-4821 glemte speilet.')
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(page)
}

function facts(page: Page) {
  return page.getByRole('region', { name: 'Ansvar og frist' })
}

// Historikk is folded last on the record; its text counts while folded.
function history(page: Page) {
  return page
    .getByRole('list', { includeHidden: true })
    .filter({ hasText: 'Meldte avviket' })
}

// Spec 0007, AC-9, AC-11, AC-12, AC-14: the faglig leder edits "Ansvar og frist" (a moved due
// date asks for a reason), cancels and reopens from "Flere valg"; the reporter edits only the
// description.
test('the case page edits its fields and description, and cancels and reopens', async ({
  browser,
  baseURL,
  data,
}) => {
  // Several people sign in and walk the whole thread.
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const base = `/s/${school.slug}`

  // The reporter may edit the description, and nothing else.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  const tp = asTeacher.page
  await report(tp, base, 'Elevmappe lå igjen i bilen')
  const description = tp.getByRole('region', { name: 'Hva det gjelder' })
  await description.getByRole('button', { name: 'Endre' }).click()
  await description
    .getByLabel('Beskrivelse')
    .fill('Elevmappa til elev E-4821 lå ulåst i bilen over natta.')
  await description
    .getByLabel('Hvordan ble det oppdaget?')
    .selectOption({ label: 'Under hospitering' })
  await description.getByRole('button', { name: 'Lagre' }).click()
  await expect(description).toContainText('lå ulåst i bilen over natta')
  await expect(description).toContainText('Under hospitering')
  await expect(history(tp)).toContainText('Oppdaterte beskrivelsen')
  // "Ansvar og frist" reads, but does not edit, for the reporter.
  await unfold(tp, 'Ansvar og frist')
  await expect(facts(tp).getByRole('button', { name: 'Endre' })).toHaveCount(0)
  await expect(tp.getByRole('button', { name: 'Flere valg' })).toHaveCount(0)
  await asTeacher.context.close()

  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await open(page, `${base}/saker/AVV-1`)
  await unfold(page, 'Ansvar og frist')

  // Severity and a first due date: no reason asked.
  await facts(page).getByRole('button', { name: 'Endre' }).click()
  await facts(page).getByLabel('Alvorlighet').selectOption({ label: 'Høy' })
  // The leader sets the category (spec 0018, AC-1).
  await facts(page)
    .getByLabel('Hva slags')
    .selectOption({ label: 'Brutt rutine' })
  await facts(page).getByLabel('Frist', { exact: true }).fill('2026-12-01')
  await expect(facts(page).getByLabel('Hvorfor flyttes fristen?')).toHaveCount(
    0,
  )
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(facts(page)).toContainText('1. desember')
  await expect(history(page)).toContainText(
    'Endret alvorlighet fra Ikke satt til Høy',
  )
  await expect(history(page)).toContainText('Satte frist 1. desember')
  await expect(history(page)).toContainText(
    'Endret hva slags fra Nestenulykke til Brutt rutine',
  )

  // Moving it asks why, and the reason shows on the timeline.
  await facts(page).getByRole('button', { name: 'Endre' }).click()
  await facts(page).getByLabel('Frist', { exact: true }).fill('2026-12-15')
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(facts(page).getByText('Fyll ut dette feltet.')).toBeVisible()
  await facts(page)
    .getByLabel('Hvorfor flyttes fristen?')
    .fill('Venter på svar fra eleven')
  await facts(page).getByRole('button', { name: 'Lagre' }).click()
  await expect(history(page)).toContainText(
    'Flyttet fristen fra 1. desember til 15. desember: Venter på svar fra eleven',
  )

  // Cancel with a reason, then reopen.
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await page.getByRole('menuitem', { name: 'Avbryt saken' }).click()
  const cancel = page.getByRole('dialog', { name: 'Avbryt saken' })
  await cancel.getByRole('button', { name: 'Avbryt saken' }).click()
  await expect(cancel.getByText('Fyll ut dette feltet.')).toBeVisible()
  await cancel.getByLabel('Grunn').fill('Meldt to ganger')
  await cancel.getByRole('button', { name: 'Avbryt saken' }).click()
  await expect(cancel).toBeHidden()
  await expect(history(page)).toContainText('Avbrøt saken: Meldt to ganger')
  await expect(
    page.getByText('Saken er avbrutt.', { exact: true }),
  ).toBeVisible()
  // A cancelled case is frozen: nothing to edit, only reopen.
  await expect(facts(page).getByRole('button', { name: 'Endre' })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Avbryt saken' }),
  ).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Åpne saken igjen' }).click()
  const reopen = page.getByRole('dialog', { name: 'Åpne saken igjen' })
  await reopen.getByLabel('Grunn').fill('Var en annen hendelse')
  await reopen.getByRole('button', { name: 'Åpne saken igjen' }).click()
  await expect(reopen).toBeHidden()
  await expect(history(page)).toContainText(
    'Åpnet saken igjen: Var en annen hendelse',
  )
  await expect(page.getByRole('button', { name: 'Lukk saken' })).toBeVisible()
  await asLeader.context.close()
})

// Spec 0007, AC-13: two people have the case open. One gives it to someone else; the other saves
// the severity, is told someone changed it, keeps their input, and the second save goes through
// without undoing the owner change.
test('a stale save keeps the input and goes through the second time', async ({
  browser,
  baseURL,
  data,
}) => {
  // Several people sign in and walk the whole thread.
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const base = `/s/${school.slug}`

  const one = await signedInContext(browser, baseURL ?? '', leader)
  await report(one.page, base, 'Feil skilt')
  await unfold(one.page, 'Ansvar og frist')
  const two = await signedInContext(browser, baseURL ?? '', leader)
  await open(two.page, `${base}/saker/AVV-1`)
  await unfold(two.page, 'Ansvar og frist')

  // The second tab starts editing the severity first.
  await facts(two.page).getByRole('button', { name: 'Endre' }).click()
  await facts(two.page)
    .getByLabel('Alvorlighet')
    .selectOption({ label: 'Kritisk' })

  // Meanwhile the first tab gives the case to the teacher.
  await facts(one.page).getByRole('button', { name: 'Endre' }).click()
  const owner = facts(one.page).getByLabel('Ansvarlig')
  const current = await owner.inputValue()
  const values = await owner
    .locator('option')
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    )
  await owner.selectOption(values.find((v) => v !== current) ?? '')
  await facts(one.page).getByRole('button', { name: 'Lagre' }).click()
  const gave = history(one.page).getByText('Ga saken til')
  await expect(gave).toHaveCount(1)

  // The second tab saves and is told; its input stays.
  await facts(two.page).getByRole('button', { name: 'Lagre' }).click()
  await expect(
    facts(two.page).getByText('Noen andre har endret saken mens du skrev.', {
      exact: false,
    }),
  ).toBeVisible()
  await expect(facts(two.page).getByLabel('Alvorlighet')).toHaveValue(
    'critical',
  )
  await expect(history(two.page).getByText('Ga saken til')).toHaveCount(1)
  await facts(two.page).getByRole('button', { name: 'Se endringene' }).click()
  await expect(facts(two.page)).toContainText('Endret siden du åpnet saken')

  // Saving again goes through, and the owner change stays.
  await facts(two.page).getByRole('button', { name: 'Behold mine' }).click()
  await expect(history(two.page)).toContainText(
    'Endret alvorlighet fra Ikke satt til Kritisk',
  )
  // Only the severity was sent: the owner change is not undone.
  await expect(history(two.page).getByText('Ga saken til')).toHaveCount(1)
  await expect(history(two.page).getByText(/^Endret alvorlighet/)).toHaveCount(
    1,
  )
  await one.context.close()
  await two.context.close()
})

// Spec 0018, AC-5, AC-7 to AC-10, AC-15: a teacher reports with a suggested colleague; the faglig
// leder adds the colleague as affected, writes and shares a fact, adds a statement, parties, an
// assessment and a conclusion. The colleague then sees the spine and the shared fact only. Axe
// checks the case page with every section, on a phone and on a desktop.
test('the leader builds the record, and the affected teacher sees only what is shared', async ({
  browser,
  baseURL,
  data,
}) => {
  // Three people sign in and walk the whole thread.
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  const colleague = await data.account()
  await data.member({ schoolId: school.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  await data.member({
    schoolId: school.id,
    userId: colleague.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Kollega',
  })
  const base = `/s/${school.slug}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher)
  const tp = asTeacher.page
  await open(tp, `${base}/meld/avvik`)
  await tp
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await tp.getByLabel('Kort tittel').fill('Bremset sent')
  await tp.getByRole('button', { name: /Flere detaljer/ }).click()
  await tp
    .getByLabel('Gjelder det en lærer?')
    .selectOption({ label: 'Kari Kollega' })
  await tp.getByLabel('Hva skjedde?').fill('Elev E-4821 bremset for sent.')
  await tp.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(tp)
  // The reporter writes none of the leader's sections, and adds nobody.
  await expect(tp.getByRole('region', { name: 'Uttalelser' })).toHaveCount(0)
  await expect(tp.getByText('Foreslått berørt lærer')).toHaveCount(0)
  await asTeacher.context.close()

  const asLeader = await signedInContext(browser, baseURL ?? '', leader)
  const page = asLeader.page
  await open(page, `${base}/saker/AVV-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(page)

  // The suggestion, with the confirm line.
  await unfold(page, 'Personer')
  const people = page.getByRole('region', { name: 'Personer' })
  await expect(people).toContainText('Foreslått berørt lærer: Kari Kollega')
  await people.getByRole('button', { name: 'Legg til som berørt' }).click()
  const confirm = page.getByRole('dialog', { name: 'Legg til som berørt' })
  await expect(confirm).toContainText(
    'Kari Kollega får se saken og alt som er delt med berørt lærer.',
  )
  await confirm.getByRole('button', { name: 'Legg til som berørt' }).click()
  await expect(confirm).toBeHidden()
  await expect(people).toContainText('Kari Kollega · Berørt lærer')
  await expect(people.getByText('Foreslått berørt lærer')).toHaveCount(0)
  await expect(history(page)).toContainText(
    'La til Kari Kollega som berørt lærer',
  )

  // A fact shared at once, and one kept back.
  const facts = page.getByRole('region', { name: 'Fakta' })
  await facts.getByLabel(/^Faktum/).fill('Skjedde i rundkjøringen.')
  await facts.getByLabel('Del med berørt lærer nå').check()
  await facts.getByRole('button', { name: 'Legg til' }).click()
  await expect(facts).toContainText('Skjedde i rundkjøringen.')
  await expect(facts).toContainText('Delt med berørt lærer')
  await facts.getByLabel(/^Faktum/).fill('Kollega mener noe annet.')
  await facts.getByRole('button', { name: 'Legg til' }).click()
  await expect(facts).toContainText('Kollega mener noe annet.')

  // A statement needs who gave it.
  const statements = page.getByRole('region', { name: 'Uttalelser' })
  await statements
    .getByLabel(/^Uttalelse/)
    .fill('Eleven sa at bremsen var tung.')
  await statements.getByRole('button', { name: 'Legg til' }).click()
  await expect(statements.getByText('Fyll ut dette feltet.')).toBeVisible()
  await statements
    .getByLabel('Hvem kom med uttalelsen?')
    .selectOption({ label: 'Elev' })
  await statements.getByRole('button', { name: 'Legg til' }).click()
  await expect(statements).toContainText('Fra: Elev')

  // Parties: a colleague by name and a student by id.
  const parties = page.getByRole('region', { name: 'Parter' })
  await parties.getByRole('button', { name: 'Endre' }).click()
  await parties.getByRole('button', { name: 'Legg til part' }).click()
  await parties.getByLabel('Rolle').selectOption({ label: 'Berørt lærer' })
  await parties.getByLabel(/^Person/).selectOption({ label: 'Kari Kollega' })
  await parties.getByRole('button', { name: 'Legg til part' }).click()
  await parties.getByLabel('Rolle').nth(1).selectOption({ label: 'Elev' })
  await parties.getByLabel('Elevnummer eller beskrivelse').fill('E-4821')
  await parties.getByRole('button', { name: 'Lagre' }).click()
  await expect(parties).toContainText('Kari Kollega')
  await expect(parties).toContainText('E-4821')

  // An immediate action on a case with no severity hints, but saves.
  const assessment = page.getByRole('region', { name: 'Vurdering' })
  await assessment.getByRole('button', { name: 'Endre' }).click()
  await assessment.getByLabel('Vurderingen din').fill('Bremsen må sjekkes.')
  await assessment
    .getByLabel('Hva fant du?')
    .selectOption({ label: 'Behov for veiledning' })
  await assessment.getByLabel('Krever strakstiltak').check()
  await expect(assessment).toContainText(
    'Vurder å sette alvorlighet til høy eller kritisk',
  )
  await assessment.getByRole('button', { name: 'Lagre' }).click()
  await expect(assessment).toContainText('Behov for veiledning')
  await expect(assessment).toContainText(
    'Vurder å sette alvorlighet til høy eller kritisk',
  )

  const conclusion = page.getByRole('region', { name: 'Konklusjon' })
  await conclusion.getByRole('button', { name: 'Endre' }).click()
  await conclusion.getByLabel('Konklusjonen din').fill('Bekreftet.')
  await conclusion.getByLabel('Utfall').selectOption({ label: 'Bekreftet' })
  await conclusion.getByRole('button', { name: 'Lagre' }).click()
  await expect(conclusion).toContainText('Bekreftet.')
  await expect(history(page)).toContainText('Oppdaterte konklusjonen')

  // Axe on the case page with every section.
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      results.violations.map((v) => `${v.id}: ${v.help}`),
      `axe at ${viewport.width}px`,
    ).toEqual([])
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow, 'horizontal page scroll').toBeLessThanOrEqual(0)
  }
  await asLeader.context.close()

  // The colleague sees the spine and the shared fact, nothing else of the record.
  const asColleague = await signedInContext(browser, baseURL ?? '', colleague)
  const cp = asColleague.page
  await open(cp, `${base}/saker/AVV-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(cp)
  await expect(
    cp.getByRole('heading', { level: 1, name: 'Bremset sent' }),
  ).toBeVisible()
  const shared = cp.getByRole('region', { name: 'Fakta' })
  await expect(shared).toContainText('Skjedde i rundkjøringen.')
  await expect(shared).not.toContainText('Kollega mener noe annet.')
  await expect(shared.getByLabel(/^Faktum/)).toHaveCount(0)
  await expect(cp.getByRole('region', { name: 'Uttalelser' })).toContainText(
    'Ingenting er delt med deg ennå.',
  )
  for (const hidden of [
    'Hva det gjelder',
    'Parter',
    'Vurdering',
    'Konklusjon',
  ]) {
    await expect(
      cp.getByRole('heading', { name: hidden, exact: true }),
    ).toHaveCount(0)
  }
  await expect(cp.getByText('E-4821')).toHaveCount(0)
  await expect(cp.getByText('Foreslått berørt lærer')).toHaveCount(0)
  await asColleague.context.close()
})
