import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  appCode,
  expect,
  freshIp,
  open,
  signedInContext,
  test,
} from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

// No sideways scrolling at 390px.
async function fitsTheWidth(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

// Spec 0025, milestones 1 and 2 (AC-1 to AC-7, AC-13): on a phone, the faglig leder makes this
// year's plan keeping one suggested line and unticking the other, changes the kept line, adds a
// line for the teacher listed under "Uten linje", records a guidance, removes a line into
// "Fjernede linjer", reads a line's "Historikk", and filters the lines by status.
test('the faglig leder makes the annual plan, changes it and records a guidance', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  for (const [givenName, familyName] of [
    ['Ola', 'Hansen'],
    ['Kari', 'Nordmann'],
  ] as const) {
    const teacher = await data.account()
    await data.member({
      schoolId: school.id,
      userId: teacher.userId,
      role: 'teacher',
      givenName,
      familyName,
    })
  }
  await data.offerClass(school.id, 'B')
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' })
      .format(new Date())
      .slice(0, 4),
  )

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/arsplan`)
  await expect(
    page.getByRole('heading', { name: 'Årsplan', level: 1 }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: `Ingen årsplan for ${year}` }),
  ).toBeVisible()
  await noAxeViolations(page)

  await page.getByRole('button', { name: `Lag årsplan for ${year}` }).click()
  const create = page.getByRole('dialog', { name: `Lag årsplan for ${year}` })
  await expect(create.getByLabel('Låsedato')).not.toHaveValue('')
  // Spec 0033: the dialog says which months it plans, and the method has an example to use.
  await expect(
    create.getByText(new RegExp(`^Planen gjelder (resten av|hele) ${year}`)),
  ).toBeVisible()
  await create.getByText('Se et eksempel').click()
  await create.getByRole('button', { name: 'Bruk eksempelet' }).click()
  await expect(
    create.getByLabel('Slik gjennomføres veiledning og kontroll'),
  ).toHaveValue(/^Nye lærere følger jeg tett/)
  await expect(
    create.getByRole('button', { name: 'Bruk eksempelet' }),
  ).toBeHidden()
  await create
    .getByLabel('Slik gjennomføres veiledning og kontroll')
    .fill('Veiledningssamtale med hver lærer hvert halvår.')
  // Every suggestion starts ticked; Ola's is unticked, so he lands under "Uten linje". A routine
  // line suggests "1. halvår" while it is still ahead, from June "2. halvår" (spec 0033, AC-2).
  const half = new Date().getUTCMonth() >= 5 ? '2. halvår' : '1. halvår'
  const kari = create.getByLabel(`Kari Nordmann: Årlig oppfølging, ${half}`)
  const ola = create.getByLabel(`Ola Hansen: Årlig oppfølging, ${half}`)
  await expect(kari).toBeChecked()
  await expect(ola).toBeChecked()
  await ola.uncheck()
  await noAxeViolations(page)
  await create.getByRole('button', { name: 'Lag årsplan' }).click()
  await expect(create).toBeHidden()
  await expect(page.getByText('Årsplanen er laget')).toBeVisible()
  await expect(page.getByText(/Åpen for endringer til/)).toBeVisible()
  await expect(page.getByText('Laget', { exact: true })).toBeVisible()
  await expect(
    page.getByText('Veiledningssamtale med hver lærer hvert halvår.', {
      exact: true,
    }),
  ).toBeVisible()

  // The kept suggestion is Kari's line; "Endre linje" changes everything but the teacher.
  const group = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await expect(
    group.getByText('Årlig oppfølging', { exact: true }),
  ).toBeVisible()
  await group
    .getByRole('button', { name: 'Flere valg: Årlig oppfølging' })
    .click()
  await page.getByRole('menuitem', { name: 'Endre linje' }).click()
  const change = page.getByRole('dialog', { name: 'Endre linje' })
  await expect(change.getByLabel('Lærer')).toHaveCount(0)
  await change.getByLabel('Klasse').selectOption('B')
  await change.getByLabel('Hva det gjelder').fill('Kjøring i by, trinn 3')
  await noAxeViolations(page)
  await change.getByRole('button', { name: 'Lagre endringen' }).click()
  await expect(change).toBeHidden()
  await expect(
    group.getByText('Kjøring i by, trinn 3', { exact: true }),
  ).toBeVisible()

  // "Historikk" says what changed, who and when.
  await group.getByText('Historikk (2)').click()
  await expect(group.getByText('Endret linjen:')).toBeVisible()
  await expect(
    group.getByText(
      'Hva det gjelder: Årlig oppfølging → Kjøring i by, trinn 3',
    ),
  ).toBeVisible()
  await noAxeViolations(page)

  // "Uten linje" names Ola and opens "Legg til linje" for him.
  await page
    .getByRole('button', { name: 'Legg til linje for Ola Hansen' })
    .click()
  const line = page.getByRole('dialog', { name: 'Legg til linje' })
  await expect(line.getByLabel('Lærer')).toHaveValue(/.+/)
  // A required field left empty says so before anything is sent.
  await line.getByRole('button', { name: 'Legg til linje' }).click()
  await expect(line.getByText('Fyll ut dette feltet.').first()).toBeVisible()
  await line.getByRole('combobox', { name: /^Hva/ }).selectOption('control')
  await line.getByLabel('Hva det gjelder').fill('Sikkerhetskurs på bane')
  await line.getByLabel('Når').selectOption('second_half')
  await line.getByLabel('Formål').selectOption('routine')
  await noAxeViolations(page)
  await line.getByRole('button', { name: 'Legg til linje' }).click()
  await expect(line).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Uten linje' })).toBeHidden()

  await group
    .getByRole('button', {
      name: 'Registrer gjennomført: Kjøring i by, trinn 3',
    })
    .click()
  const record = page.getByRole('dialog', { name: 'Registrer gjennomført' })
  await expect(record.getByLabel('Dato')).not.toHaveValue('')
  await record.getByLabel('Hvordan').selectOption('conversation')
  await record
    .getByLabel('Hva ble gjort')
    .fill('Gikk gjennom trinn 3 og kjøring i rundkjøring.')
  await noAxeViolations(page)
  await record.getByRole('button', { name: 'Registrer' }).click()
  await expect(record).toBeHidden()
  await expect(group.getByText('Gjennomført 1 gang')).toBeVisible()
  await expect(
    group.getByText('Gikk gjennom trinn 3 og kjøring i rundkjøring.', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(group.getByText('Gjennomført', { exact: true })).toBeVisible()
  // A line with a counted record offers no "Fjern linje".
  await group
    .getByRole('button', { name: 'Flere valg: Kjøring i by, trinn 3' })
    .click()
  await expect(
    page.getByRole('menuitem', { name: 'Endre linje' }),
  ).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Fjern linje' })).toHaveCount(
    0,
  )
  await page.keyboard.press('Escape')

  // Ola's line is removed into "Fjernede linjer", with its history.
  const olaLines = page.getByRole('list', { name: 'Linjene for Ola Hansen' })
  await olaLines
    .getByRole('button', { name: 'Flere valg: Sikkerhetskurs på bane' })
    .click()
  await page.getByRole('menuitem', { name: 'Fjern linje' }).click()
  const remove = page.getByRole('dialog', { name: 'Fjerne linjen?' })
  await noAxeViolations(page)
  await remove.getByRole('button', { name: 'Fjern linjen' }).click()
  await expect(remove).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Fjernede linjer' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Uten linje' })).toBeVisible()
  await noAxeViolations(page)
  await fitsTheWidth(page)

  // The status filter lives in the URL, works on the lines loaded and says what it shows.
  await page.getByRole('button', { name: /^Forsinket/ }).click()
  await expect(page).toHaveURL(/status=forsinket/)
  await expect(page.getByText('Ingen linjer passer filteret.')).toBeVisible()
  await expect(
    page.getByRole('status').getByText('Viser 0 linjer'),
  ).toBeAttached()
  await page.getByRole('link', { name: 'Vis alle linjer' }).click()
  await expect(
    group.getByText('Kjøring i by, trinn 3', { exact: true }),
  ).toBeVisible()
  await context.close()
})

// Spec 0025, AC-4 and AC-5: past the lock date every change asks why. The faglig leder changes a
// line and writes the method text with a reason each, then removes the method text from the
// history with "Fjern innhold", confirming who they are first.
test('after the lock date each change asks why, and a history entry can be removed', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  test.slow()
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const memberId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' })
      .format(new Date())
      .slice(0, 4),
  )
  // The plan locks on 15 January.
  await data.planLine({
    schoolId: school.id,
    year,
    memberId,
    topic: 'Årlig oppfølging',
  })

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/arsplan`)
  await expect(
    page.getByText('Hver endring i planen må nå begrunnes.'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Endre låsedato' }),
  ).toHaveCount(0)

  const group = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await group
    .getByRole('button', { name: 'Flere valg: Årlig oppfølging' })
    .click()
  await page.getByRole('menuitem', { name: 'Endre linje' }).click()
  const change = page.getByRole('dialog', { name: 'Endre linje' })
  await change.getByLabel('Hva det gjelder').fill('Kjøring i by')
  await change.getByRole('button', { name: 'Lagre endringen' }).click()
  await expect(change.getByText('Fyll ut dette feltet.')).toBeVisible()
  await change.getByLabel('Hvorfor endres planen?').fill('Ny rutine fra mars')
  await noAxeViolations(page)
  await change.getByRole('button', { name: 'Lagre endringen' }).click()
  await expect(change).toBeHidden()
  await group.getByText('Historikk (1)').click()
  await expect(group.getByText('Grunn: Ny rutine fra mars')).toBeVisible()

  await page
    .getByRole('button', {
      name: 'Endre: Slik gjennomføres veiledning og kontroll',
    })
    .click()
  const method = page.getByRole('dialog', {
    name: 'Slik gjennomføres veiledning og kontroll',
  })
  await method
    .getByLabel('Slik gjennomføres veiledning og kontroll')
    .fill('Samtale med Ola om eleven hans.')
  await method.getByLabel('Hvorfor endres planen?').fill('Manglet')
  await noAxeViolations(page)
  await method.getByRole('button', { name: 'Lagre teksten' }).click()
  await expect(method).toBeHidden()
  await expect(page.getByText('Teksten er lagret')).toBeVisible()

  // The method text named someone, so it comes out of the history and the plan.
  await data.confirmSessions(leader.userId, 11)
  await page.getByText('Historikk for planen').click()
  await page
    .getByRole('button', { name: /^Fjern innhold: Skrev hvordan/ })
    .click()
  const redact = page.getByRole('dialog', { name: 'Fjerne innholdet?' })
  await redact.getByLabel('Hvorfor fjernes innholdet?').fill('Navn på en elev')
  await noAxeViolations(page)
  await redact.getByRole('button', { name: 'Fjern innhold' }).click()
  const stepUp = page.getByRole('dialog', { name: 'Bekreft at det er deg' })
  await stepUp
    .getByLabel('Kode fra appen eller gjenopprettingskode')
    .fill(appCode(leader) ?? '')
  await stepUp.getByRole('button', { name: 'Bekreft' }).click()
  await expect(page.getByText('Innholdet er fjernet')).toBeVisible()
  await expect(page.getByText('Samtale med Ola om eleven hans.')).toHaveCount(0)
  await expect(page.getByText('[Fjernet]', { exact: true })).toBeVisible()
  await expect(page.getByText('Innhold fjernet', { exact: true })).toBeVisible()
  await noAxeViolations(page)
  await fitsTheWidth(page)
  await context.close()
})

// Spec 0025, milestone 3 (AC-8, AC-10, AC-11, AC-14, AC-15): on a phone, the teacher follows the
// Innboks line to "Min plan" and confirms the conversation recorded on their line; the faglig leder
// sees who confirmed and withdraws it with a reason, and follows the readiness fix for the teacher
// with no line straight into "Legg til linje". Office has no "Årsplan".
test('the teacher confirms on "Min plan" and the faglig leder withdraws', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  const teacher = await data.account()
  const memberId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const other = await data.account()
  await data.member({
    schoolId: school.id,
    userId: other.userId,
    role: 'teacher',
    givenName: 'Ola',
    familyName: 'Hansen',
  })
  const office = await data.account()
  await data.member({
    schoolId: school.id,
    userId: office.userId,
    role: 'office',
  })
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Oslo',
  }).format(new Date())
  const year = Number(today.slice(0, 4))
  const lineId = await data.planLine({
    schoolId: school.id,
    year,
    memberId,
    topic: 'Årlig oppfølging',
  })
  await data.planExecution({
    schoolId: school.id,
    lineId,
    doneOn: today,
    performedBy: leaderId,
    note: 'Gikk gjennom trinn 3 sammen.',
  })

  const mine = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: { width: 390, height: 844 },
  })
  await open(mine.page, `/s/${school.slug}/i-dag`)
  await expect(
    mine.page.getByText('Du har 1 gjennomføring å bekrefte'),
  ).toBeVisible()
  await mine.page.getByRole('link', { name: 'Gå til Min plan' }).click()
  await expect(
    mine.page.getByRole('heading', { name: 'Min plan', level: 1 }),
  ).toBeVisible()
  await expect(
    mine.page.getByText('Gikk gjennom trinn 3 sammen.', { exact: true }),
  ).toBeVisible()
  await noAxeViolations(mine.page)
  await mine.page
    .getByRole('button', { name: /^Bekreft at dette stemmer: / })
    .click()
  await expect(
    mine.page.getByText('Gjennomføringen er bekreftet'),
  ).toBeVisible()
  await expect(mine.page.getByText(/^Du bekreftet /)).toBeVisible()
  await expect(
    mine.page.getByRole('button', { name: /^Bekreft at dette stemmer/ }),
  ).toHaveCount(0)
  await noAxeViolations(mine.page)
  await fitsTheWidth(mine.page)
  await mine.context.close()

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/arsplan`)
  const group = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await expect(group.getByText(/^Bekreftet av Kari Nordmann /)).toBeVisible()
  await group.getByRole('button', { name: /^Trekk tilbake: / }).click()
  const withdraw = page.getByRole('dialog', {
    name: 'Trekke tilbake gjennomføringen?',
  })
  await withdraw.getByRole('button', { name: 'Trekk tilbake' }).click()
  await expect(withdraw.getByText('Fyll ut dette feltet.')).toBeVisible()
  await withdraw
    .getByLabel('Hvorfor trekkes den tilbake?')
    .fill('Registrert på feil lærer')
  await noAxeViolations(page)
  await withdraw.getByRole('button', { name: 'Trekk tilbake' }).click()
  await expect(withdraw).toBeHidden()
  await expect(
    page.getByText('Gjennomføringen er trukket tilbake'),
  ).toBeVisible()
  await expect(
    group.getByText('Trukket tilbake: Registrert på feil lærer'),
  ).toBeVisible()
  await expect(
    group.getByRole('button', { name: /^Trekk tilbake/ }),
  ).toHaveCount(0)
  await noAxeViolations(page)
  await fitsTheWidth(page)

  // Ola has no line this year: the readiness fix opens "Legg til linje" with him chosen.
  await open(page, `/s/${school.slug}/laerere/klasser`)
  await page
    .getByRole('link', { name: 'Legg til linje for Ola Hansen' })
    .click()
  const line = page.getByRole('dialog', { name: 'Legg til linje' })
  await expect(line).toBeVisible()
  await expect(page).not.toHaveURL(/ny=/)
  await expect(line.getByLabel('Lærer').locator('option:checked')).toHaveText(
    'Ola Hansen',
  )
  await context.close()

  // Office has no "Årsplan" in the menu and gets the not found page.
  const desk = await signedInContext(browser, baseURL ?? '', office)
  await open(desk.page, `/s/${school.slug}/i-dag`)
  await expect(
    desk.page.getByRole('heading', { name: 'I dag', level: 1 }),
  ).toBeVisible()
  await expect(desk.page.getByRole('link', { name: 'Årsplan' })).toHaveCount(0)
  await open(desk.page, `/s/${school.slug}/arsplan`)
  await expect(
    desk.page.getByRole('heading', { name: 'Fant ikke siden', level: 1 }),
  ).toBeVisible()
  await desk.context.close()
})

// Spec 0025, milestone 4 (AC-16): on a phone, the faglig leder closes last year's plan, writing
// why the line never carried out was not, finds the plan frozen with no overdue badge, and opens
// the year again with a reason the history keeps.
test('the faglig leder closes the year with a reason per line and reopens it', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  const ids: Record<string, string> = {}
  for (const [givenName, familyName] of [
    ['Kari', 'Nordmann'],
    ['Ola', 'Hansen'],
  ] as const) {
    const teacher = await data.account()
    ids[givenName] = await data.member({
      schoolId: school.id,
      userId: teacher.userId,
      role: 'teacher',
      givenName,
      familyName,
    })
  }
  // Last year's plan can always be closed: 1 December of it has passed.
  const year =
    Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' })
        .format(new Date())
        .slice(0, 4),
    ) - 1
  await data.planLine({
    schoolId: school.id,
    year,
    memberId: ids.Kari ?? '',
    topic: 'Årlig oppfølging',
  })
  const done = await data.planLine({
    schoolId: school.id,
    year,
    memberId: ids.Ola ?? '',
    topic: 'Kjøring i by',
  })
  await data.planExecution({
    schoolId: school.id,
    lineId: done,
    doneOn: `${year}-06-10`,
    performedBy: leaderId,
    note: 'Gikk gjennom kjøring i by.',
  })

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/arsplan?ar=${year}`)
  const kari = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await expect(kari.getByText(/dager forsinket$/)).toBeVisible()

  await page.getByRole('button', { name: 'Avslutt året' }).click()
  const close = page.getByRole('dialog', { name: `Avslutte året ${year}?` })
  // Only the line never carried out asks why.
  await expect(
    close.getByLabel('Hvorfor ble den ikke gjennomført?'),
  ).toHaveCount(1)
  await expect(
    close.getByRole('group', { name: /^Kari Nordmann: Årlig oppfølging/ }),
  ).toBeVisible()
  await close.getByRole('button', { name: 'Avslutt året' }).click()
  await expect(close.getByText('Fyll ut dette feltet.')).toBeVisible()
  await close
    .getByLabel('Hvorfor ble den ikke gjennomført?')
    .fill('Læreren var sykmeldt i høst')
  await noAxeViolations(page)
  await close.getByRole('button', { name: 'Avslutt året' }).click()
  await expect(close).toBeHidden()

  // The frozen plan: the reason on the line, no overdue badge, nothing to change.
  await expect(
    page.getByText(/^Året er avsluttet, og planen kan ikke endres/),
  ).toBeVisible()
  await expect(
    kari.getByText('Ikke gjennomført fordi: Læreren var sykmeldt i høst'),
  ).toBeVisible()
  await expect(page.getByText(/dager forsinket$/)).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^Registrer gjennomført/ }),
  ).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Flere valg/ })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Legg til linje' }),
  ).toHaveCount(0)
  await noAxeViolations(page)
  await fitsTheWidth(page)

  await page.getByRole('button', { name: 'Åpne året igjen' }).click()
  const reopen = page.getByRole('dialog', { name: `Åpne året ${year} igjen?` })
  await reopen
    .getByLabel('Hvorfor åpnes året igjen?')
    .fill('Glemte å registrere en samtale')
  await noAxeViolations(page)
  await reopen.getByRole('button', { name: 'Åpne året igjen' }).click()
  await expect(reopen).toBeHidden()
  await expect(page.getByText('Året er åpnet igjen')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Avslutt året' })).toBeVisible()
  // The reason stays on the line, and the history keeps the close and the reopen.
  await expect(
    kari.getByText('Ikke gjennomført fordi: Læreren var sykmeldt i høst'),
  ).toBeVisible()
  await page.getByText('Historikk for planen').click()
  await expect(page.getByText('Avsluttet året.')).toBeVisible()
  await expect(page.getByText('Åpnet året igjen.')).toBeVisible()
  await expect(
    page.getByText('Grunn: Glemte å registrere en samtale'),
  ).toBeVisible()
  await noAxeViolations(page)
  await fitsTheWidth(page)
  await context.close()
})

// Issue 236: a line carried out after its period asks why, and keeps its planned period and the
// day it was done, with the reason, under the line.
test('a line done after its period says so, with why', async ({
  browser,
  baseURL,
  data,
  leader,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const kari = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  // Last year, so the day after January is always in the plan year and not after today.
  const year =
    Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' })
        .format(new Date())
        .slice(0, 4),
    ) - 1
  await data.planLine({
    schoolId: school.id,
    year,
    memberId: kari,
    topic: 'Kjøring i by',
    periodEnd: `${year}-01-31`,
  })

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/arsplan?ar=${year}`)
  const lines = page.getByRole('list', { name: 'Linjene for Kari Nordmann' })
  await lines
    .getByRole('button', { name: 'Registrer gjennomført: Kjøring i by' })
    .click()
  const record = page.getByRole('dialog', { name: 'Registrer gjennomført' })
  const why = record.getByLabel('Hvorfor ble den gjort etter perioden?')
  // Inside the period nothing is asked; after it, the reason is offered.
  await record.getByLabel('Dato').fill(`${year}-01-20`)
  await expect(why).toHaveCount(0)
  await record.getByLabel('Dato').fill(`${year}-03-04`)
  await expect(why).toBeVisible()
  await why.fill('Læreren var syk i januar.')
  await record.getByLabel('Hvordan').selectOption('conversation')
  await record.getByLabel('Hva ble gjort').fill('Samtale om kjøring i by.')
  await noAxeViolations(page)
  await record.getByRole('button', { name: 'Registrer' }).click()
  await expect(record).toBeHidden()

  await expect(
    lines.getByText('Gjennomført etter perioden', { exact: true }),
  ).toBeVisible()
  await expect(
    lines.getByText(
      'Planlagt januar, gjennomført 4. mars ' +
        `${year}. Grunn: Læreren var syk i januar.`,
    ),
  ).toBeVisible()
  await noAxeViolations(page)
  await fitsTheWidth(page)
  await context.close()
})
