import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }

async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

// Meld avvik with only what it requires; the page stays on the form and shows the receipt.
async function report(
  page: Page,
  base: string,
  input: { kind: string; title: string },
) {
  await open(page, `${base}/meld/avvik`)
  await page.getByLabel('Hva slags avvik?').selectOption({ label: input.kind })
  await page.getByLabel('Kort tittel').fill(input.title)
  await page.getByLabel('Hva skjedde?').fill('Elev E-4821 var med.')
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await expect(page.getByRole('link', { name: 'Åpne saken' })).toBeVisible()
}

// Spec 0032, AC-14 and AC-23: one Saker list for every kind, narrowed by kind chips and the
// Filtrer sheet, all in the URL; a teacher sees only their own; an empty filter offers a reset;
// the old deviation list's address lands on Saker with its filter mapped.
test('Saker narrows by kind and filter in the URL, shows a teacher only theirs, and resets', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const quiet = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({ schoolId: quiet.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  await report(asTeacher.page, base, {
    kind: 'Nestenulykke',
    title: 'Bremset for sent',
  })

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: desktop,
  })
  const page = asLeader.page
  await report(page, base, {
    kind: 'Annet utstyr i stykker',
    title: 'Speil løst',
  })

  // Both open deviations, each one link with its reference in the name.
  await open(page, `${base}/saker`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Saker' }),
  ).toBeVisible()
  const rows = page.locator('[data-list-row]')
  await expect(rows).toHaveCount(2)
  await expect(
    page.getByRole('link', { name: /AVV-1: Bremset for sent/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /AVV-2: Speil løst/ }),
  ).toBeVisible()
  await expect(
    page.getByText('2 saker, den som haster mest først'),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // A kind chip is pressed and lives in the URL.
  const kinds = page.getByRole('group', { name: 'Hva slags saker' })
  await kinds.getByRole('button', { name: 'Avvik', exact: true }).click()
  await expect(page).toHaveURL(/type=avv/)
  await expect(
    kinds.getByRole('button', { name: 'Avvik', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(2)

  // Filtrer: Lukket matches nothing, the button counts the filter, a reload keeps it.
  await page.getByRole('button', { name: 'Filtrer' }).click()
  const sheet = page.getByRole('dialog', { name: 'Filtrer saker' })
  await sheet.getByRole('radio', { name: 'Lukket' }).check()
  await sheet.getByRole('button', { name: 'Vis saker' }).click()
  await expect(page).toHaveURL(/status=closed/)
  await expect(page.getByText('Ingen saker passer filteret')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Filtrer, 1 filter på' }),
  ).toBeVisible()
  await page.reload()
  await page.waitForFunction(() => !('$_TSR' in window))
  await expect(page.getByText('Ingen saker passer filteret')).toBeVisible()
  expect(await axeViolations(page), 'axe on the filter empty state').toEqual([])
  await page.getByRole('link', { name: 'Nullstill filteret' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/saker$`))
  await expect(rows).toHaveCount(2)

  // The old deviation list's address lands on Saker, its status mapped (AC-23).
  await open(page, `${base}/avvik?status=cancelled`)
  await expect(page).toHaveURL(/\/saker\?type=avv&status=closed$/)

  // A value the list does not know falls back to the default, never an error page.
  await open(page, `${base}/saker?status=gammel&class=ZZ9`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Saker' }),
  ).toBeVisible()

  // A school with no case says so, and offers Meld.
  await open(page, `/s/${quiet.slug}/saker`)
  await expect(page.getByText('Ingen åpne saker')).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Meld' }),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the empty school').toEqual([])
  await asLeader.context.close()

  // At 390px the teacher sees only their own case, as a row edge to edge.
  const tp = asTeacher.page
  await open(tp, `${base}/saker`)
  await expect(tp.locator('[data-list-row]')).toHaveCount(1)
  await expect(
    tp.getByRole('link', { name: /AVV-1: Bremset for sent/ }),
  ).toBeVisible()
  await expect(tp.getByText('Speil løst')).toHaveCount(0)
  expect(await axeViolations(tp), 'axe on the phone list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asTeacher.context.close()
})

// "Vis flere" (spec 0032, AC-14): the first 50 rows, then the next page under the same chip, with
// focus on the first new row. MØT-1 to MØT-51 are a day apart, so the soonest come first.
test('"Vis flere" adds the next page of Saker and moves focus to its first row', async ({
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
  })
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo',
  }).format(new Date())
  for (let n = 1; n <= 51; n++) {
    const day = new Date(`${today}T12:00:00Z`)
    day.setUTCDate(day.getUTCDate() + n)
    await data.meeting({
      schoolId: school.id,
      title: `Personalmøte ${n}`,
      ownerMemberId: leaderId,
      dueOn: day.toISOString().slice(0, 10),
      category: 'all_staff',
    })
  }
  const { page, context } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
    { viewport: desktop },
  )
  await open(page, `/s/${school.slug}/saker?type=mot`)
  const rows = page.locator('[data-list-row]')
  await expect(rows).toHaveCount(50)
  await expect(
    page.getByText('50+ saker, den som haster mest først'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Vis flere' }).click()
  await expect(rows).toHaveCount(51)
  await expect(rows.last()).toContainText('Personalmøte 51')
  await expect(rows.last()).toBeFocused()
  await expect(page.getByRole('button', { name: 'Vis flere' })).toHaveCount(0)
  await context.close()
})

// Spec 0032, AC-21 and AC-14: a row that leaves because the filter changed goes at once; only a
// row that leaves after an action folds. A follow up and a meeting, then the "Møter" chip: the
// follow up must never show as a folding row beside the meeting.
test('a Saker filter change drops the old rows at once instead of folding them', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const leader = await data.account()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo',
  }).format(new Date())
  const soon = new Date(`${today}T12:00:00Z`)
  soon.setUTCDate(soon.getUTCDate() + 7)
  const dueOn = soon.toISOString().slice(0, 10)
  await data.followUp({
    schoolId: school.id,
    title: 'Nytt speil i bil 2',
    reporterMemberId: leaderId,
    ownerMemberId: leaderId,
    dueOn,
  })
  await data.meeting({
    schoolId: school.id,
    title: 'Personalmøte høst',
    ownerMemberId: leaderId,
    dueOn,
    category: 'all_staff',
  })
  const { page, context } = await signedInContext(
    browser,
    baseURL ?? '',
    leader,
    { viewport: desktop },
  )
  await open(page, `/s/${school.slug}/saker`)
  const rows = page.locator('[data-list-row]')
  await expect(rows).toHaveCount(2)

  // Notes any row marked leaving from here on, however briefly it shows.
  await page.evaluate(() => {
    const seen = window as unknown as { sawLeaving?: boolean }
    seen.sawLeaving = false
    new MutationObserver(() => {
      if (document.querySelector('[data-leaving]')) seen.sawLeaving = true
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-leaving'],
    })
  })
  await page
    .getByRole('group', { name: 'Hva slags saker' })
    .getByRole('button', { name: 'Møter', exact: true })
    .click()
  await expect(page).toHaveURL(/type=mot/)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Personalmøte høst')

  // Give a fold its whole `--motion-slow` and a little more, then ask whether one ever showed.
  const sawLeaving = await page.evaluate(async () => {
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue('--motion-slow')
      .trim()
    const ms = Number.parseFloat(value) * (value.endsWith('ms') ? 1 : 1000)
    await new Promise((resolve) => setTimeout(resolve, ms + 200))
    return (window as unknown as { sawLeaving?: boolean }).sawLeaving
  })
  expect(sawLeaving, 'a row folded after a filter change').toBe(false)
  await expect(page.locator('[data-leaving]')).toHaveCount(0)
  await context.close()
})
