import AxeBuilder from '@axe-core/playwright'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'
import { holdToasts, settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }

async function axeViolations(page: Page) {
  // Contrast is read from the settled page, not a button mid transition.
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

// Spec 0019, AC-1, AC-2, AC-5 and AC-12: the leader makes a follow up for a teacher from
// "Nytt tiltak", the case page shows it with its deadline, and the teacher's "Tiltak" page lists it
// under "Gjelder meg", at 390px and by keyboard.
test('a leader creates a follow up for a teacher, who finds it on the Tiltak page', async ({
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

  // "Nytt tiltak" sits in the inbox header for a leader.
  await open(page, `${base}/innboks`)
  await page.getByRole('link', { name: 'Nytt tiltak' }).click()
  await page.waitForURL(`**${base}/tiltak/ny`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nytt tiltak' }),
  ).toBeVisible()
  // The creator owns it unless they pick another.
  await expect(page.getByLabel('Ansvarlig')).toHaveValue(/.+/)
  await expect(
    page.getByLabel('Ansvarlig').locator('option:checked'),
  ).toHaveText('Liv Leder')
  expect(await axeViolations(page), 'axe on the form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // Nothing filled in: the required fields say so. A past deadline is refused.
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await expect(page.getByText('Fyll ut dette feltet.').first()).toBeVisible()
  await page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await page.getByLabel('Frist').fill('2020-01-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await expect(
    page.getByText('Fristen kan ikke være før i dag.').first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the errors').toEqual([])

  // By keyboard: pick the teacher, a deadline ahead, and create.
  await page.getByLabel('Ansvarlig').focus()
  await page.getByLabel('Ansvarlig').selectOption({ label: 'Tor Lærer' })
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/sak\/TIL-1$/)

  // The case page reuses the deviation page's shell: type, step, owner and deadline.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Øv på speilrutinen' }),
  ).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByText('Tiltak', { exact: true })).toBeVisible()
  await expect(main.getByText('Tor Lærer').first()).toBeVisible()
  await expect(main.getByText('1. juni').first()).toBeVisible()
  expect(await axeViolations(page), 'axe on the case page').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The leader's list shows every follow up by default.
  await page.setViewportSize(desktop)
  await open(page, `${base}/tiltak`)
  const table = page.getByRole('table', { name: 'Tiltak, de nyeste først' })
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(page.getByLabel('Gjelder')).toHaveValue('alle')
  expect(await axeViolations(page), 'axe on the leader list').toEqual([])
  await asLeader.context.close()

  // The teacher finds it in the menu, under "Gjelder meg", as a card at 390px.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/tiltak`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Tiltak' }),
  ).toBeVisible()
  await expect(tp.getByLabel('Gjelder')).toHaveValue('meg')
  await expect(tp.getByRole('link', { name: 'Nytt tiltak' })).toHaveCount(0)
  await expect(tp.getByRole('link', { name: 'TIL-1' })).toBeVisible()
  await expect(tp.getByRole('main').getByText('Åpen')).toBeVisible()
  expect(await axeViolations(tp), 'axe on the teacher list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // A teacher cannot open "Nytt tiltak".
  await tp.goto(`${base}/tiltak/ny`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Nytt tiltak' }),
  ).toHaveCount(0)
  await asTeacher.context.close()

  // Another teacher, on no follow up, sees the empty state.
  const asOther = await signedInContext(browser, baseURL ?? '', other, {
    viewport: phone,
  })
  await open(asOther.page, `${base}/tiltak`)
  await expect(
    asOther.page.getByRole('heading', { name: 'Ingen tiltak ennå' }),
  ).toBeVisible()
  expect(await axeViolations(asOther.page), 'axe on the empty state').toEqual(
    [],
  )
  await asOther.context.close()
})

// Spec 0019, AC-3 and AC-4: the owner writes the description, adds, reorders and ticks
// subtasks, and logs progress at 390px; the controller reads it all on a desktop, writes progress
// and cannot tick.
test('the owner works a follow up through its sections, and the controller only adds progress', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const owner = await data.account()
  const controller = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({
    schoolId: school.id,
    userId: owner.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const controllerId = await data.member({
    schoolId: school.id,
    userId: controller.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Kontroll',
  })
  const base = `/s/${school.slug}`

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: desktop,
  })
  await open(asLeader.page, `${base}/tiltak/ny`)
  await asLeader.page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await asLeader.page
    .getByLabel('Ansvarlig')
    .selectOption({ label: 'Tor Lærer' })
  await asLeader.page.getByLabel('Frist').fill('2099-06-01')
  await asLeader.page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await asLeader.page.waitForURL(/\/sak\/TIL-1$/)
  await asLeader.context.close()

  const asOwner = await signedInContext(browser, baseURL ?? '', owner, {
    viewport: phone,
  })
  const page = asOwner.page
  await open(page, `${base}/sak/TIL-1`)

  // "Beskrivelse": what must be done, with the health hint.
  const description = page.getByRole('region', { name: 'Beskrivelse' })
  await expect(description).toContainText('Ingen beskrivelse ennå.')
  await description.getByRole('button', { name: 'Rediger' }).click()
  await expect(
    description.getByText(/Ikke skriv helseopplysninger/),
  ).toBeVisible()
  await description
    .getByLabel(/^Hva skal gjøres/)
    .fill('Tre økter med speil og skulderblikk.')
  await description.getByRole('button', { name: 'Lagre' }).click()
  await expect(description).toContainText(
    'Tre økter med speil og skulderblikk.',
  )

  // "Deloppgaver": two added, the second moved up by keyboard.
  const subtasks = page.getByRole('region', { name: 'Deloppgaver' })
  await expect(subtasks).toContainText('Ingen deloppgaver ennå.')
  await subtasks.getByRole('button', { name: 'Rediger' }).click()
  await subtasks.getByRole('button', { name: 'Legg til deloppgave' }).click()
  const first = subtasks.getByRole('group', { name: 'Deloppgave 1' })
  await first.getByLabel(/^Hva skal gjøres/).fill('Les rutinen')
  await subtasks.getByRole('button', { name: 'Legg til deloppgave' }).click()
  const second = subtasks.getByRole('group', { name: 'Deloppgave 2' })
  await second.getByLabel(/^Hva skal gjøres/).fill('Øv i bilen')
  await second.getByLabel('Frist').fill('2020-01-01')
  expect(await axeViolations(page), 'axe on the subtask form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await second.getByRole('button', { name: 'Flytt deloppgave 2 opp' }).focus()
  await page.keyboard.press('Enter')
  await expect(
    subtasks
      .getByRole('group', { name: 'Deloppgave 1' })
      .getByLabel(/^Hva skal gjøres/),
  ).toHaveValue('Øv i bilen')
  // At the top its "opp" button is gone, so focus moves to its "ned" button (issue 129).
  await expect(
    subtasks.getByRole('button', { name: 'Flytt deloppgave 1 ned' }),
  ).toBeFocused()
  await subtasks.getByRole('button', { name: 'Lagre' }).click()
  const items = subtasks.getByRole('listitem')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toContainText('Øv i bilen')
  await expect(items.first()).toContainText('Frist 1. januar')
  await expect(items.first()).toContainText('Forfalt')

  // Ticked by keyboard: done today by the server's clock, and no longer overdue.
  const tick = subtasks.getByRole('checkbox', { name: 'Øv i bilen' })
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(subtasks.getByText('Ferdig: Øv i bilen')).toBeVisible()
  await expect(tick).toBeChecked()
  await expect(items.first()).toContainText(/Ferdig \d+\. \p{L}+/u)
  await expect(items.first()).not.toContainText('Forfalt')
  await expect(
    subtasks.getByRole('checkbox', { name: 'Les rutinen' }),
  ).not.toBeChecked()

  // "Fremdrift": one entry.
  const progress = page.getByRole('region', { name: 'Fremdrift' })
  await progress.getByLabel(/^Hva er gjort/).fill('Første økt holdt.')
  await progress.getByRole('button', { name: 'Legg til' }).click()
  await expect(progress).toContainText('Første økt holdt.')
  await expect(progress.getByRole('button', { name: 'Legg til' })).toBeEnabled()
  await expect(
    page.getByRole('main').getByText('Oppdaterte deloppgavene').first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the sections').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asOwner.context.close()

  // The controller reads every section, cannot tick or edit, and adds progress.
  await data.followUpInControl({
    schoolId: school.id,
    number: 1,
    controllerMemberId: controllerId,
  })
  const asController = await signedInContext(
    browser,
    baseURL ?? '',
    controller,
    { viewport: desktop },
  )
  const cp = asController.page
  await open(cp, `${base}/sak/TIL-1`)
  const theirSubtasks = cp.getByRole('region', { name: 'Deloppgaver' })
  await expect(theirSubtasks).toContainText('Øv i bilen')
  await expect(theirSubtasks).toContainText('Les rutinen')
  await expect(theirSubtasks.getByRole('checkbox')).toHaveCount(0)
  await expect(theirSubtasks.getByRole('button')).toHaveCount(0)
  await expect(
    cp.getByRole('region', { name: 'Beskrivelse' }).getByRole('button'),
  ).toHaveCount(0)
  const theirProgress = cp.getByRole('region', { name: 'Fremdrift' })
  await theirProgress.getByLabel(/^Hva er gjort/).fill('Sett økt to.')
  await theirProgress.getByRole('button', { name: 'Legg til' }).click()
  await expect(theirProgress).toContainText('Sett økt to.')
  await expect(
    theirProgress.getByRole('button', { name: 'Legg til' }),
  ).toBeEnabled()
  expect(await axeViolations(cp), 'axe for the controller').toEqual([])
  await cp.setViewportSize(phone)
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asController.context.close()
})

// Spec 0019, AC-2 "Flere detaljer": collapsed until opened, a found date after today refused, the
// kind, priority and affected teachers set at create with "<Navn> får se saken", and the
// teacher it concerns sees the follow up and its description. At 390px, by keyboard.
test('a leader adds more details to a new follow up, and the teacher it concerns sees them', async ({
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
  await open(page, `${base}/tiltak/ny`)
  const more = page.getByRole('button', { name: 'Flere detaljer' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByLabel('Beskrivelse')).toHaveCount(0)
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(more).toHaveAttribute('aria-expanded', 'true')

  await page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByLabel('Beskrivelse').fill('Tre økter med speil.')
  await page.getByLabel('Når ble behovet oppdaget?').fill('2099-01-01')
  await page.getByLabel('Hva slags').selectOption({ label: 'Endring i rutine' })
  await page.getByLabel('Prioritet').selectOption({ label: 'Høy' })
  const tor = page.getByRole('checkbox', { name: 'Tor Lærer' })
  await tor.focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Tor Lærer får se saken')).toBeVisible()
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await expect(
    page.getByText('Datoen kan ikke være frem i tid').first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the details').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  await page.getByLabel('Når ble behovet oppdaget?').fill('2020-01-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await page.waitForURL(/\/sak\/TIL-1$/)
  const main = page.getByRole('main')
  await expect(page.getByRole('region', { name: 'Beskrivelse' })).toContainText(
    'Tre økter med speil.',
  )
  await expect(main.getByText('Endring i rutine').first()).toBeVisible()
  await expect(main.getByText('Høy').first()).toBeVisible()
  await expect(main.getByText('Tor Lærer').first()).toBeVisible()
  await asLeader.context.close()

  // The teacher finds it under "Gjelder meg" and reads its description.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/tiltak`)
  await tp.getByRole('link', { name: 'TIL-1' }).click()
  await tp.waitForURL(/\/sak\/TIL-1$/)
  await expect(tp.getByRole('region', { name: 'Beskrivelse' })).toContainText(
    'Tre økter med speil.',
  )
  expect(await axeViolations(tp), 'axe for the teacher').toEqual([])
  await asTeacher.context.close()
})

// Spec 0019, AC-6 to AC-8: the owner sends a follow up to control at 390px; the controller finds
// it under "Til kontroll" in the inbox on a desktop, sends it back with what must be done, and,
// sent again, approves and closes it at 390px. Each move takes the controller off the case.
test('the owner sends a follow up to control, and the controller sends it back, then approves it', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const owner = await data.account()
  const controller = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({
    schoolId: school.id,
    userId: owner.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  await data.member({
    schoolId: school.id,
    userId: controller.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Kontroll',
  })
  const base = `/s/${school.slug}`

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: desktop,
  })
  await open(asLeader.page, `${base}/tiltak/ny`)
  await asLeader.page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await asLeader.page
    .getByLabel('Ansvarlig')
    .selectOption({ label: 'Tor Lærer' })
  await asLeader.page.getByLabel('Frist').fill('2099-06-01')
  await asLeader.page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await asLeader.page.waitForURL(/\/sak\/TIL-1$/)
  await asLeader.context.close()

  // The owner starts the work, then sends it to control by keyboard at 390px.
  const asOwner = await signedInContext(browser, baseURL ?? '', owner, {
    viewport: phone,
  })
  const op = asOwner.page
  await open(op, `${base}/sak/TIL-1`)
  await op.getByRole('button', { name: 'Start arbeidet' }).click()
  await op
    .getByRole('dialog')
    .getByRole('button', { name: 'Start arbeidet' })
    .click()
  await expect(op.getByRole('dialog', { name: 'Start arbeidet' })).toHaveCount(
    0,
  )
  const sendToControl = async () => {
    await op.getByRole('button', { name: 'Send til kontroll' }).click()
    const dialog = op.getByRole('dialog', { name: 'Send til kontroll' })
    await expect(dialog).toBeVisible()
    // The owner is not offered as controller.
    await expect(
      dialog
        .getByLabel(/^Kontrollør/)
        .locator('option', { hasText: 'Tor Lærer' }),
    ).toHaveCount(0)
    return dialog
  }
  let dialog = await sendToControl()
  await dialog.getByRole('button', { name: 'Send til kontroll' }).click()
  await expect(dialog.getByText('Fyll ut dette feltet.')).toBeVisible()
  expect(await axeViolations(op), 'axe on the send dialog').toEqual([])
  expect(await sideways(op), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await dialog.getByLabel(/^Kontrollør/).focus()
  await dialog
    .getByLabel(/^Kontrollør/)
    .selectOption({ label: 'Kari Kontroll' })
  await dialog.getByRole('button', { name: 'Send til kontroll' }).focus()
  await op.keyboard.press('Enter')
  await expect(
    op.getByRole('dialog', { name: 'Send til kontroll' }),
  ).toHaveCount(0)
  const main = op.getByRole('main')
  await expect(
    main.getByText('Tiltaket er sendt til kontroll og venter på kontrolløren.'),
  ).toBeVisible()
  await expect(
    main.getByText('Satte Kari Kontroll som kontrollør'),
  ).toBeVisible()
  // In control the owner neither closes nor sends back.
  await expect(
    op.getByRole('button', { name: 'Godkjenn og lukk' }),
  ).toHaveCount(0)
  await expect(op.getByRole('button', { name: 'Send tilbake' })).toHaveCount(0)
  await expect(op.getByRole('button', { name: 'Lukk saken' })).toHaveCount(0)
  expect(await axeViolations(op), 'axe in control, for the owner').toEqual([])

  // The controller finds it under "Til kontroll" in the inbox, on a desktop.
  const asController = await signedInContext(
    browser,
    baseURL ?? '',
    controller,
    { viewport: desktop },
  )
  const cp = asController.page
  await open(cp, `${base}/innboks`)
  const group = cp.getByRole('region', { name: /^Til kontroll/ })
  await expect(group).toContainText('Øv på speilrutinen')
  await expect(group).toContainText('Sendt til deg for kontroll')
  expect(await axeViolations(cp), 'axe on the inbox').toEqual([])
  await group
    .getByRole('link', { name: 'Kontroller: Øv på speilrutinen' })
    .click()
  await cp.waitForURL(/\/sak\/TIL-1$/)
  await expect(
    cp
      .getByRole('main')
      .getByText(/Godkjenn og lukk det, eller send det tilbake/),
  ).toBeVisible()

  // "Send tilbake" asks what must be done.
  await cp.getByRole('button', { name: 'Send tilbake' }).click()
  const back = cp.getByRole('dialog', { name: 'Send tilbake' })
  await back.getByRole('button', { name: 'Send tilbake' }).click()
  await expect(back.getByText('Fyll ut dette feltet.').first()).toBeVisible()
  expect(await axeViolations(cp), 'axe on send back').toEqual([])
  await back
    .getByLabel(/^Hva må gjøres/)
    .fill('Legg ved referatet fra veiledningen.')
  await back.getByRole('button', { name: 'Send tilbake' }).click()
  // Off the case now, the controller lands in the inbox, where it is gone.
  await cp.waitForURL(`**${base}/innboks`)
  await expect(cp.getByText('Tiltaket er sendt tilbake').first()).toBeVisible()
  await expect(
    cp.getByRole('main').getByText('Øv på speilrutinen'),
  ).toHaveCount(0)

  // The owner reads why, and sends it to control again.
  await open(op, `${base}/sak/TIL-1`)
  await expect(
    main.getByText('Legg ved referatet fra veiledningen.').first(),
  ).toBeVisible()
  await expect(
    main.getByText('Kari Kontroll er ikke lenger kontrollør'),
  ).toBeVisible()
  dialog = await sendToControl()
  await dialog
    .getByLabel(/^Kontrollør/)
    .selectOption({ label: 'Kari Kontroll' })
  await dialog.getByRole('button', { name: 'Send til kontroll' }).click()
  await expect(
    op.getByRole('dialog', { name: 'Send til kontroll' }),
  ).toHaveCount(0)

  // At 390px the controller approves and closes it, with a note.
  await cp.setViewportSize(phone)
  await open(cp, `${base}/sak/TIL-1`)
  await cp.getByRole('button', { name: 'Godkjenn og lukk' }).click()
  const approve = cp.getByRole('dialog', { name: 'Godkjenn og lukk' })
  await expect(approve).toContainText('kontrolløren fjernes fra det')
  await approve.getByLabel(/^Notat/).fill('Godt dokumentert.')
  expect(await axeViolations(cp), 'axe on approve').toEqual([])
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // The first answer is lost after the server took the move. Sent again, the repeat answers
  // `not_found` now the controller is off the case, and they still land in the inbox.
  let lost = false
  await cp.route('**/_serverFn/**', async (route) => {
    const sent = route.request().postData() ?? ''
    if (lost || !sent.includes('Godt dokumentert.')) {
      await route.continue()
      return
    }
    lost = true
    await route.fetch()
    await route.abort()
  })
  await approve.getByRole('button', { name: 'Godkjenn og lukk' }).focus()
  await cp.keyboard.press('Enter')
  await expect(approve.getByText('Kunne ikke lagre. Prøv igjen.')).toBeVisible()
  await approve.getByRole('button', { name: 'Godkjenn og lukk' }).click()
  await cp.waitForURL(`**${base}/innboks`)
  await cp.unrouteAll({ behavior: 'wait' })
  await expect(
    cp.getByText('Tiltaket er godkjent og lukket').first(),
  ).toBeVisible()
  expect(await axeViolations(cp), 'axe on the inbox after').toEqual([])
  await asController.context.close()

  // The owner sees it closed, with the controller's note.
  await open(op, `${base}/sak/TIL-1`)
  await expect(main.getByText('Saken er lukket.')).toBeVisible()
  await expect(main.getByText('Godt dokumentert.').first()).toBeVisible()
  expect(await axeViolations(op), 'axe on the closed follow up').toEqual([])
  expect(await sideways(op), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asOwner.context.close()
})

// Spec 0019, AC-9 to AC-11: a teacher reports a deviation that concerns a colleague; the leader
// makes a follow up from it with "Opprett tiltak", prefilled with the colleague and "<Navn> får se
// saken", at 390px and by keyboard; both cases show "Koblede saker" and the link line on a
// desktop, and the reporter, who cannot see the follow up, sees neither.
test('a leader creates a follow up from a deviation, and both cases show the link', async ({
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
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  await data.member({
    schoolId: school.id,
    userId: colleague.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Kollega',
  })
  const base = `/s/${school.slug}`

  const asReporter = await signedInContext(browser, baseURL ?? '', reporter, {
    viewport: phone,
  })
  const rp = asReporter.page
  await open(rp, `${base}/meld-avvik`)
  await rp
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await rp.getByLabel('Kort tittel').fill('Bremset sent')
  await rp
    .getByLabel('Gjelder det en lærer?')
    .selectOption({ label: 'Kari Kollega' })
  await rp.getByLabel('Hva skjedde?').fill('Elev E-4821 bremset for sent.')
  await rp.getByRole('button', { name: 'Meld avvik' }).click()
  await rp.waitForURL(`**${base}/sak/AVV-1`)
  // The reporter leads nothing, so is offered no follow up.
  await expect(rp.getByRole('link', { name: 'Opprett tiltak' })).toHaveCount(0)

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/sak/AVV-1`)
  const people = page.getByRole('region', { name: 'Personer' })
  await people.getByRole('button', { name: 'Legg til som berørt' }).click()
  const confirm = page.getByRole('dialog', { name: 'Legg til som berørt' })
  await confirm.getByRole('button', { name: 'Legg til som berørt' }).click()
  await expect(confirm).toBeHidden()
  await expect(people).toContainText('Kari Kollega · Berørt lærer')
  const linked = page.getByRole('region', { name: 'Koblede saker' })
  await expect(linked).toContainText('Ingen koblede saker.')

  // "Opprett tiltak" in the conclusion, by keyboard, opens the prefilled form.
  const spawn = page.getByRole('link', { name: 'Opprett tiltak' }).first()
  await spawn.focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(`**${base}/tiltak/ny?fra=*`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nytt tiltak' }),
  ).toBeVisible()
  await expect(page.getByText('Lages fra AVV-1: Bremset sent')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Flere detaljer' }),
  ).toHaveAttribute('aria-expanded', 'true')
  await expect(
    page.getByRole('checkbox', { name: 'Kari Kollega' }),
  ).toBeChecked()
  await expect(page.getByText('Kari Kollega får se saken')).toBeVisible()
  await expect(page.getByLabel('Tittel')).toHaveValue('')
  expect(await axeViolations(page), 'axe on the prefilled form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  await page.getByLabel('Tittel').fill('Øv på bremsing')
  await page.getByLabel('Frist').fill('2099-06-01')
  await page.getByRole('button', { name: 'Opprett tiltak' }).focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/sak\/TIL-1$/)
  const fromRegion = page.getByRole('region', { name: 'Koblede saker' })
  await expect(fromRegion).toContainText('Laget fra')
  await expect(fromRegion.getByRole('link', { name: 'AVV-1' })).toBeVisible()
  await expect(fromRegion).toContainText('Bremset sent')
  await expect(page.getByRole('main')).toContainText('Laget fra AVV-1')
  await expect(
    page.getByRole('main').getByText('Kari Kollega').first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the follow up').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // On a desktop the deviation lists the follow up made from it, and its line.
  await page.setViewportSize(desktop)
  await fromRegion.getByRole('link', { name: 'AVV-1' }).click()
  await page.waitForURL(`**${base}/sak/AVV-1`)
  const madeHere = page.getByRole('region', { name: 'Koblede saker' })
  await expect(madeHere.getByRole('heading', { name: 'Tiltak' })).toBeVisible()
  await expect(madeHere).toContainText('Laget herfra')
  await expect(madeHere.getByRole('link', { name: 'TIL-1' })).toBeVisible()
  await expect(madeHere).toContainText('Øv på bremsing')
  await expect(madeHere).toContainText('Status: Åpen')
  await expect(page.getByRole('main')).toContainText(
    'Tiltak TIL-1 laget herfra',
  )
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Opprett tiltak' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await axeViolations(page), 'axe on the deviation').toEqual([])
  await asLeader.context.close()

  // The reporter cannot see the follow up, so sees no link and no line about it.
  await rp.reload()
  await expect(rp.getByRole('region', { name: 'Koblede saker' })).toContainText(
    'Ingen koblede saker.',
  )
  await expect(rp.getByRole('main')).not.toContainText('TIL-1')
  expect(await axeViolations(rp), 'axe for the reporter').toEqual([])
  expect(await sideways(rp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asReporter.context.close()
})

// Spec 0019, AC-12: the full "Tiltak" list. The leader uses the presets and every filter in the
// URL on a desktop; the controller, a teacher, gets their own "Til kontroll" preset and cards at
// 390px; a teacher no follow up concerns gets the empty state. axe on each.
test('the Tiltak list filters in the URL, with presets per role, cards at 390px and empty states', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const leader = await data.account()
  const owner = await data.account()
  const controller = await data.account()
  const bystander = await data.account()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  const ownerId = await data.member({
    schoolId: school.id,
    userId: owner.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const controllerId = await data.member({
    schoolId: school.id,
    userId: controller.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Kontroll',
  })
  await data.member({
    schoolId: school.id,
    userId: bystander.userId,
    role: 'teacher',
    givenName: 'Åse',
    familyName: 'Annen',
  })
  const today = osloDay(new Date())
  const followUp = (
    input: Omit<
      Parameters<typeof data.followUp>[0],
      'schoolId' | 'reporterMemberId'
    >,
  ) =>
    data.followUp({ schoolId: school.id, reporterMemberId: leaderId, ...input })
  // TIL-1 to TIL-5.
  await followUp({
    title: 'Øv på rygging',
    ownerMemberId: ownerId,
    dueOn: addDays(today, -5),
    severity: 'high',
    category: 'training_guidance',
  })
  await followUp({
    title: 'Bytt speil i bil 3',
    ownerMemberId: ownerId,
    dueOn: addDays(today, 3),
    step: 'in_progress',
    category: 'equipment',
  })
  await followUp({
    title: 'Oppdater rutinen',
    ownerMemberId: ownerId,
    dueOn: addDays(today, -2),
    step: 'for_control',
    controllerMemberId: controllerId,
  })
  await followUp({
    title: 'Gammel og lukket',
    ownerMemberId: leaderId,
    dueOn: addDays(today, -30),
    step: 'closed',
  })
  await followUp({
    title: 'Planlegg fagmøtet',
    ownerMemberId: leaderId,
    dueOn: addDays(today, 40),
  })
  const base = `/s/${school.slug}`

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: desktop,
  })
  const page = asLeader.page
  await open(page, `${base}/tiltak`)
  const table = page.getByRole('table', { name: 'Tiltak, de nyeste først' })
  const rows = table.getByRole('row')
  // Each row's reference link, which the assertions wait on until the new rows are in.
  const references = table.getByRole('rowheader').getByRole('link')
  // The header row, then the four open follow ups, newest first.
  await expect(rows).toHaveCount(5)
  await expect(references).toHaveText(['TIL-5', 'TIL-3', 'TIL-2', 'TIL-1'])
  const first = rows.filter({ hasText: 'TIL-1' })
  await expect(first).toContainText('Øv på rygging')
  await expect(first).toContainText('Høy')
  await expect(first).toContainText('Tor Lærer')
  await expect(first).toContainText('Uten klasse')
  await expect(first.getByText('Forfalt')).toBeVisible()
  await expect(rows.filter({ hasText: 'TIL-3' })).toContainText('Til kontroll')
  await expect(
    rows.filter({ hasText: 'TIL-2' }).getByText('Forfalt'),
  ).toHaveCount(0)
  expect(await axeViolations(page), 'axe on the leader’s list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The presets are whole URLs, the current one marked as the page.
  const presets = page.getByRole('navigation', { name: 'Snarveier' })
  await presets.getByRole('link', { name: 'Forfalt' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/tiltak\\?frist=overdue$`))
  await expect(rows).toHaveCount(3)
  await expect(references).toHaveText(['TIL-3', 'TIL-1'])
  await expect(presets.getByRole('link', { name: 'Forfalt' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByLabel('Frist')).toHaveValue('overdue')
  await presets.getByRole('link', { name: 'Til kontroll' }).click()
  // A leader sees every follow up in control.
  await expect(page).toHaveURL(
    new RegExp(`${base}/tiltak\\?status=for_control$`),
  )
  await expect(rows).toHaveCount(2)
  await expect(references).toHaveText(['TIL-3'])
  await expect(
    presets.getByRole('link', { name: 'Forfalt' }),
  ).not.toHaveAttribute('aria-current', 'page')
  await presets.getByRole('link', { name: 'Mine' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/tiltak\\?ansvarlig=meg$`))
  await expect(rows).toHaveCount(2)
  await expect(references).toHaveText(['TIL-5'])
  await expect(page.getByLabel('Ansvarlig')).toHaveValue('meg')

  // Every filter lives in the URL and combines with the others.
  await page.getByLabel('Ansvarlig').selectOption({ label: 'Tor Lærer' })
  await expect(page).toHaveURL(new RegExp(`ansvarlig=${ownerId}`))
  await expect(rows).toHaveCount(4)
  await page.getByLabel('Frist').selectOption({ label: 'Neste 7 dager' })
  await expect(page).toHaveURL(/frist=week/)
  await expect(rows).toHaveCount(2)
  await expect(references).toHaveText(['TIL-2'])
  await page.getByLabel('Frist').selectOption({ label: 'Alle' })
  await page.getByLabel('Status').selectOption({ label: 'Alle' })
  await page.getByLabel('Ansvarlig').selectOption({ label: 'Alle' })
  await expect(page).toHaveURL(new RegExp(`${base}/tiltak\\?status=all$`))
  await expect(rows).toHaveCount(6)
  await page
    .getByLabel('Hva slags')
    .selectOption({ label: 'Teknisk eller utstyr' })
  await expect(page).toHaveURL(/category=equipment/)
  await expect(rows).toHaveCount(2)
  await expect(references).toHaveText(['TIL-2'])
  // A reload keeps the filters.
  await page.reload()
  await page.waitForFunction(() => !('$_TSR' in window))
  await expect(rows).toHaveCount(2)
  await expect(page.getByLabel('Hva slags')).toHaveValue('equipment')
  await expect(page.getByLabel('Status')).toHaveValue('all')
  // One that matches nothing says so, and the reset brings the plain list back.
  await page.getByLabel('Hva slags').selectOption({ label: 'Dokumentasjon' })
  await expect(page.getByText('Ingen tiltak passer filteret.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the filter empty state').toEqual([])
  await page.getByRole('link', { name: 'Nullstill filter' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/tiltak$`))
  await expect(rows).toHaveCount(5)

  // Values the list does not know fall back to their defaults, never an error page.
  await open(
    page,
    `${base}/tiltak?status=gammel&frist=igaar&ansvarlig=noen&kontroll=deg&category=near_miss`,
  )
  await expect(rows).toHaveCount(5)
  await expect(page.getByLabel('Status')).toHaveValue('open')
  await expect(page.getByLabel('Frist')).toHaveValue('all')
  await expect(page.getByLabel('Ansvarlig')).toHaveValue('')
  await asLeader.context.close()

  // The controller, a teacher, at 390px: theirs by default, as cards, and "Til kontroll" adds
  // `kontroll=meg`. No roster in "Ansvarlig".
  const asController = await signedInContext(
    browser,
    baseURL ?? '',
    controller,
    {
      viewport: phone,
    },
  )
  const cp = asController.page
  await open(cp, `${base}/tiltak`)
  const cards = cp.getByRole('table', { name: 'Tiltak, de nyeste først' })
  // The header row is hidden on a phone, so the one card is the only row.
  await expect(cards.getByRole('row')).toHaveCount(1)
  const card = cards.getByRole('row').first()
  await expect(card.getByRole('link', { name: 'TIL-3' })).toBeVisible()
  await expect(card.getByText('Oppdater rutinen')).toBeVisible()
  await expect(card.getByText('Tor Lærer')).toBeVisible()
  await expect(card.getByText('Forfalt')).toBeVisible()
  await expect(card.getByText('Til kontroll')).toBeVisible()
  // The columns the card leaves out.
  await expect(card.getByText('Uten klasse')).toBeHidden()
  await expect(cp.getByLabel('Gjelder')).toHaveValue('meg')
  await expect(cp.getByLabel('Ansvarlig').locator('option')).toHaveCount(2)
  expect(await axeViolations(cp), 'axe on the phone list').toEqual([])
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await cp
    .getByRole('navigation', { name: 'Snarveier' })
    .getByRole('link', { name: 'Til kontroll' })
    .click()
  await expect(cp).toHaveURL(
    new RegExp(`${base}/tiltak\\?status=for_control&kontroll=meg$`),
  )
  await expect(cards.getByRole('row')).toHaveCount(1)
  await expect(cp.getByLabel('Status')).toHaveValue('for_control')
  expect(await axeViolations(cp), 'axe on the phone preset').toEqual([])
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // No filter shows `kontroll=meg`, so it goes once the status leaves "Til kontroll".
  await cp.getByLabel('Status').selectOption({ label: 'Alle' })
  await expect(cp).toHaveURL(new RegExp(`${base}/tiltak\\?status=all$`))
  await expect(cards.getByRole('row')).toHaveCount(1)
  await asController.context.close()

  // The owner's "Til kontroll" lists nothing: they own TIL-3 but do not control it.
  const asOwner = await signedInContext(browser, baseURL ?? '', owner, {
    viewport: phone,
  })
  await open(asOwner.page, `${base}/tiltak?status=for_control&kontroll=meg`)
  await expect(
    asOwner.page.getByText('Ingen tiltak passer filteret.'),
  ).toBeVisible()
  await open(asOwner.page, `${base}/tiltak?frist=overdue`)
  await expect(
    asOwner.page
      .getByRole('table', { name: 'Tiltak, de nyeste først' })
      .getByRole('row'),
  ).toHaveCount(2)
  await asOwner.context.close()

  // A teacher no follow up concerns: the empty state, never a count of the others.
  const asBystander = await signedInContext(browser, baseURL ?? '', bystander, {
    viewport: phone,
  })
  const bp = asBystander.page
  await open(bp, `${base}/tiltak`)
  await expect(bp.getByText('Ingen tiltak gjelder deg ennå.')).toBeVisible()
  await expect(bp.getByRole('link', { name: 'Nytt tiltak' })).toHaveCount(0)
  await expect(bp.getByRole('main')).not.toContainText('TIL-')
  expect(await axeViolations(bp), 'axe on the empty list').toEqual([])
  expect(await sideways(bp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asBystander.context.close()
})

// "Vis flere" on a filtered list (spec 0019, AC-12, issue 161): the next page keeps the filter,
// so the rows it adds match it too, and focus moves to the first of them.
test('"Vis flere" on a filtered Tiltak list adds the next page with the same filter', async ({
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
  const dueOn = addDays(osloDay(new Date()), 10)
  const followUp = (title: string, category: string) =>
    data.followUp({
      schoolId: school.id,
      reporterMemberId: leaderId,
      ownerMemberId: leaderId,
      title,
      dueOn,
      category,
    })
  // TIL-1 to TIL-52 about equipment, with a documentation one in between (TIL-26) that the
  // filter leaves out on both pages.
  for (let n = 1; n <= 53; n++) {
    await (n === 26
      ? followUp('Oppdater rutinen', 'documentation')
      : followUp(`Utstyr ${n}`, 'equipment'))
  }

  const { page, context } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
    { viewport: desktop },
  )
  await open(page, `/s/${school.slug}/tiltak?category=equipment`)
  const table = page.getByRole('table', { name: 'Tiltak, de nyeste først' })
  const references = table.getByRole('rowheader').getByRole('link')
  await expect(references).toHaveCount(50)
  await expect(references.first()).toHaveText('TIL-53')
  await page.getByRole('button', { name: 'Vis flere' }).click()
  await expect(references).toHaveCount(52)
  await expect(references.last()).toHaveText('TIL-1')
  await expect(table).not.toContainText('Oppdater rutinen')
  await expect(references.nth(50)).toBeFocused()
  await expect(page.getByRole('button', { name: 'Vis flere' })).toHaveCount(0)
  await context.close()
})
