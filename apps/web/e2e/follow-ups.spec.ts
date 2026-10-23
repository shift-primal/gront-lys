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
// "Nytt tiltak", the case page shows it with its deadline, and the teacher finds it in Saker
// (spec 0032, AC-14), at 390px and by keyboard.
test('a leader creates a follow up for a teacher, who finds it in Saker', async ({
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

  // "Nytt tiltak" opens from Meld, on its own address (spec 0032, AC-19).
  await open(page, `${base}/meld/tiltak`)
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
  await openReceiptCase(page)

  // The case page reuses the deviation page's shell: type, step, owner and deadline.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Øv på speilrutinen' }),
  ).toBeVisible()
  const main = page.getByRole('main')
  await expect(
    main.getByText('Tiltak', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await expect(
    main.getByText('Tor Lærer').filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(
    main.getByText('1. juni').filter({ visible: true }).first(),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the case page').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // Saker under the Tiltak chip lists it for the leader; the old list lands there (AC-23).
  await page.setViewportSize(desktop)
  await open(page, `${base}/tiltak`)
  await expect(page).toHaveURL(new RegExp(`${base}/saker\\?type=til$`))
  await expect(page.locator('[data-list-row]')).toHaveCount(1)
  expect(await axeViolations(page), 'axe on the leader list').toEqual([])
  await asLeader.context.close()

  // The teacher finds it in Saker, as a row at 390px, and Meld offers no follow up.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/saker`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Saker' }),
  ).toBeVisible()
  await expect(
    tp.getByRole('link', { name: /^TIL-1: Øv på speilrutinen/ }),
  ).toBeVisible()
  expect(await axeViolations(tp), 'axe on the teacher list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await open(tp, `${base}/meld`)
  await expect(tp.getByRole('link', { name: /Et tiltak/ })).toHaveCount(0)
  // A teacher cannot open "Nytt tiltak".
  await tp.goto(`${base}/meld/tiltak`)
  await expect(
    tp.getByRole('heading', { level: 1, name: 'Nytt tiltak' }),
  ).toHaveCount(0)
  await asTeacher.context.close()

  // Another teacher, on no follow up, sees the empty state.
  const asOther = await signedInContext(browser, baseURL ?? '', other, {
    viewport: phone,
  })
  await open(asOther.page, `${base}/saker`)
  await expect(
    asOther.page.getByRole('heading', { name: 'Ingen åpne saker' }),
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
  await open(asLeader.page, `${base}/meld/tiltak`)
  await asLeader.page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await asLeader.page
    .getByLabel('Ansvarlig')
    .selectOption({ label: 'Tor Lærer' })
  await asLeader.page.getByLabel('Frist').fill('2099-06-01')
  await asLeader.page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await openReceiptCase(asLeader.page)
  await asLeader.context.close()

  const asOwner = await signedInContext(browser, baseURL ?? '', owner, {
    viewport: phone,
  })
  const page = asOwner.page
  await open(page, `${base}/saker/TIL-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(page)

  // "Beskrivelse": what must be done, with the health hint.
  const description = page.getByRole('region', { name: 'Beskrivelse' })
  await expect(description).toContainText('Ingen beskrivelse ennå.')
  await description.getByRole('button', { name: 'Endre' }).click()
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
  await subtasks.getByRole('button', { name: 'Endre' }).click()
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
  await unfold(page, 'Historikk')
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
  await open(cp, `${base}/saker/TIL-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(cp)
  const theirSubtasks = cp.getByRole('region', { name: 'Deloppgaver' })
  await expect(theirSubtasks).toContainText('Øv i bilen')
  await expect(theirSubtasks).toContainText('Les rutinen')
  await expect(theirSubtasks.getByRole('checkbox')).toHaveCount(0)
  // Only the fold's own toggle: nothing to edit or move.
  await expect(theirSubtasks.getByRole('button')).toHaveCount(1)
  await expect(
    cp.getByRole('region', { name: 'Beskrivelse' }).getByRole('button'),
  ).toHaveCount(1)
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
  await open(page, `${base}/meld/tiltak`)
  const more = page.getByRole('button', { name: 'Flere detaljer' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  // The fold keeps its fields mounted, only hidden, so nothing typed is lost (spec 0032, AC-20).
  await expect(page.getByLabel('Beskrivelse')).toBeHidden()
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
  await openReceiptCase(page)
  const main = page.getByRole('main')
  await expect(page.getByRole('region', { name: 'Beskrivelse' })).toContainText(
    'Tre økter med speil.',
  )
  await unfold(page, 'Ansvar og frist')
  await expect(main.getByText('Endring i rutine').first()).toBeVisible()
  await expect(main.getByText('Høy').first()).toBeVisible()
  await unfold(page, 'Personer')
  await expect(
    page.getByRole('region', { name: 'Personer' }).getByText('Tor Lærer'),
  ).toBeVisible()
  await asLeader.context.close()

  // The teacher finds it in Saker and reads its description.
  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const tp = asTeacher.page
  await open(tp, `${base}/saker`)
  await tp.getByRole('link', { name: /^TIL-1: / }).click()
  await tp.waitForURL(/\/saker\/TIL-1$/)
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
  await open(asLeader.page, `${base}/meld/tiltak`)
  await asLeader.page.getByLabel('Tittel').fill('Øv på speilrutinen')
  await asLeader.page
    .getByLabel('Ansvarlig')
    .selectOption({ label: 'Tor Lærer' })
  await asLeader.page.getByLabel('Frist').fill('2099-06-01')
  await asLeader.page.getByRole('button', { name: 'Opprett tiltak' }).click()
  await openReceiptCase(asLeader.page)
  await asLeader.context.close()

  // The owner starts the work, then sends it to control by keyboard at 390px.
  const asOwner = await signedInContext(browser, baseURL ?? '', owner, {
    viewport: phone,
  })
  const op = asOwner.page
  await open(op, `${base}/saker/TIL-1`)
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
  await unfold(op, 'Historikk')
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
  await open(cp, `${base}/i-dag`)
  const group = cp.getByRole('region', { name: 'Neste' })
  await expect(group).toContainText('Øv på speilrutinen')
  await expect(group).toContainText('Sendt til deg for kontroll')
  expect(await axeViolations(cp), 'axe on the inbox').toEqual([])
  await group.getByRole('link', { name: /^TIL-1: Øv på speilrutinen/ }).click()
  await cp.waitForURL(/\/saker\/TIL-1\?fra=i-dag$/)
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
  await cp.waitForURL(`**${base}/i-dag`)
  await expect(cp.getByText('Tiltaket er sendt tilbake').first()).toBeVisible()
  await expect(
    cp.getByRole('main').getByText('Øv på speilrutinen'),
  ).toHaveCount(0)

  // The owner reads why, and sends it to control again.
  await open(op, `${base}/saker/TIL-1`)
  await unfold(op, 'Historikk')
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
  await open(cp, `${base}/saker/TIL-1`)
  await cp.getByRole('button', { name: 'Godkjenn og lukk' }).click()
  const approve = cp.getByRole('dialog', { name: 'Godkjenn og lukk' })
  await expect(approve).toContainText('kontrolløren fjernes fra det')
  await approve.getByLabel(/^Notat/).fill('Godt dokumentert.')
  expect(await axeViolations(cp), 'axe on approve').toEqual([])
  expect(await sideways(cp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  // The first answer is lost after the server took the move. Sent again, the repeat answers
  // `not_found` now the controller is off the case, and they still land on the list.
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
  // Opened straight, not from a list, so it returns to Saker (spec 0032, AC-16).
  await cp.waitForURL(`**${base}/saker`)
  await cp.unrouteAll({ behavior: 'wait' })
  await expect(
    cp.getByText('Tiltaket er godkjent og lukket').first(),
  ).toBeVisible()
  expect(await axeViolations(cp), 'axe on the inbox after').toEqual([])
  await asController.context.close()

  // The owner sees it closed, with the controller's note.
  await open(op, `${base}/saker/TIL-1`)
  await expect(main.getByText('Saken er lukket.')).toBeVisible()
  await unfold(op, 'Historikk')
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
  await open(rp, `${base}/meld/avvik`)
  await rp
    .getByLabel('Hva slags avvik?')
    .selectOption({ label: 'Nestenulykke' })
  await rp.getByLabel('Kort tittel').fill('Bremset sent')
  await rp.getByRole('button', { name: /Flere detaljer/ }).click()
  await rp
    .getByLabel('Gjelder det en lærer?')
    .selectOption({ label: 'Kari Kollega' })
  await rp.getByLabel('Hva skjedde?').fill('Elev E-4821 bremset for sent.')
  await rp.getByRole('button', { name: 'Meld avvik' }).click()
  await openReceiptCase(rp)
  // The reporter leads nothing, so is offered no follow up.
  await expect(rp.getByRole('link', { name: 'Opprett tiltak' })).toHaveCount(0)

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const page = asLeader.page
  await open(page, `${base}/saker/AVV-1`)
  // A record opens only its current step's sections (spec 0032, AC-17).
  await unfoldAll(page)
  await unfold(page, 'Personer')
  await unfold(page, 'Koblede saker')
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
  await page.waitForURL(`**${base}/meld/tiltak?fra=*`)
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
  await openReceiptCase(page)
  await unfold(page, 'Koblede saker')
  const fromRegion = page.getByRole('region', { name: 'Koblede saker' })
  await expect(fromRegion).toContainText('Laget fra')
  await expect(fromRegion.getByRole('link', { name: 'AVV-1' })).toBeVisible()
  await expect(fromRegion).toContainText('Bremset sent')
  await expect(page.getByRole('main')).toContainText('Laget fra AVV-1')
  await unfold(page, 'Personer')
  await expect(
    page.getByRole('region', { name: 'Personer' }).getByText('Kari Kollega'),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the follow up').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // On a desktop the deviation lists the follow up made from it, and its line.
  await page.setViewportSize(desktop)
  await fromRegion.getByRole('link', { name: 'AVV-1' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/saker/AVV-1$`))
  // The old record stays until the new one has loaded, so wait for its title first.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bremset sent' }),
  ).toBeVisible()
  await unfold(page, 'Koblede saker')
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
  await unfold(rp, 'Koblede saker')
  await expect(rp.getByRole('region', { name: 'Koblede saker' })).toContainText(
    'Ingen koblede saker.',
  )
  await expect(rp.getByRole('main')).not.toContainText('TIL-1')
  expect(await axeViolations(rp), 'axe for the reporter').toEqual([])
  expect(await sideways(rp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asReporter.context.close()
})
