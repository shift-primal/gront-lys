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
