import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  open,
  openReceiptCase,
  signedInContext,
  test,
} from './support/fixtures'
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

// Spec 0026, AC-2, AC-7, AC-8 and AC-9 at 390px: the faglig leder plans a hospitering of a
// teacher from the empty "Hospitering" list, marks it done, closes it with a reason in place of
// the joint closing, counts it on the teacher's line in the annual plan, and finds it under
// "Tidligere"; "Opprett tiltak" and "Ta opp i møte" sit under "Flere valg".
test('the faglig leder plans, closes and counts a hospitering, and finds it in Saker', async ({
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
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Lærer',
  })
  // Two days back, so the date is past in Oslo whatever the runner's clock.
  const done = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
  const year = Number(done.slice(0, 4))
  await data.planLine({
    schoolId: school.id,
    year,
    memberId: teacherId,
    topic: 'Kjøring i by',
  })
  const base = `/s/${school.slug}`

  const { page } = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })

  // The old list lands on Saker under the Hospitering chip (spec 0032, AC-23); nothing yet.
  await open(page, `${base}/hospitering`)
  await expect(page).toHaveURL(new RegExp(`${base}/saker\\?type=hos$`))
  await expect(page.getByText('Ingen saker passer filteret')).toBeVisible()
  expect(await axeViolations(page), 'axe on the empty list').toEqual([])
  // Meld leads to "Ny hospitering" (AC-19).
  await open(page, `${base}/meld`)
  await page.getByRole('link', { name: /^Hospitering/ }).click()
  await page.waitForURL(`**${base}/meld/hospitering`)

  await page
    .getByLabel('Hva slags')
    .selectOption({ label: 'Faglig leders hospitering' })
  await page.getByLabel('Hvem observeres').selectOption({ label: 'Kari Lærer' })
  await page.getByLabel('Dato').fill(done)
  await page.getByRole('combobox', { name: /^Arena/ }).selectOption({
    label: 'Kjøretime',
  })
  await page.getByLabel('Formål og forventninger').fill('Se kjøring i by.')
  await page
    .getByLabel('Hvordan kom den i stand')
    .selectOption({ label: 'Planlagt' })
  expect(await axeViolations(page), 'axe on the form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Lagre hospiteringen' }).click()
  await openReceiptCase(page)

  // Marked done, then closed with a reason in place of the joint closing.
  await page.getByRole('button', { name: 'Flytt til gjennomført' }).click()
  const observed = page.getByRole('dialog', { name: 'Flytt til gjennomført' })
  await observed.getByRole('button', { name: 'Flytt til gjennomført' }).click()
  await expect(observed).toBeHidden()
  await page.getByRole('button', { name: 'Lukk saken' }).click()
  const close = page.getByRole('dialog', { name: 'Lukk saken' })
  await close
    .getByLabel('Hvorfor lukkes den uten felles avslutning?')
    .fill('Samtalen ble tatt muntlig.')
  await close.getByRole('button', { name: 'Lukk saken' }).click()
  await expect(close).toBeHidden()

  // "Tell for årsplanen": the teacher's line, the note from the plan's purpose.
  await page.getByRole('button', { name: 'Tell for årsplanen' }).click()
  const count = page.getByRole('dialog', { name: 'Tell for årsplanen' })
  await expect(count.getByLabel('Hva ble gjort')).toHaveValue(
    'Se kjøring i by.',
  )
  await count.getByRole('radio', { name: /^Kjøring i by/ }).check()
  expect(await axeViolations(page), 'axe on the count dialog').toEqual([])
  await count.getByRole('button', { name: 'Tell', exact: true }).click()
  await expect(count).toBeHidden()
  await expect(page.getByText('Telt for årsplanen: Kjøring i by')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Tell for årsplanen' }),
  ).toHaveCount(0)
  expect(await axeViolations(page), 'axe on the case page').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // A leader of the case makes a follow up or a meeting from it.
  await page.getByRole('button', { name: 'Flere valg' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Opprett tiltak' }),
  ).toBeVisible()
  await expect(
    page.getByRole('menuitem', { name: 'Ta opp i møte' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')

  // Saker: closed, so under Lukket, with the day it closed (spec 0032, AC-14).
  await open(page, `${base}/saker?type=hos&status=closed`)
  const row = page.getByRole('link', {
    name: /^HOS-1: Faglig leders hospitering/,
  })
  await expect(row).toBeVisible()
  await expect(row).toContainText('Lukket')
  expect(await axeViolations(page), 'axe on the list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)
})
