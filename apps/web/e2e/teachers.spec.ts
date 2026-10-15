import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  freshIp,
  open,
  signedInContext,
  test,
} from './support/fixtures'

async function noAxeViolations(page: Page) {
  // Overlays fade in over 150ms; read contrast from the settled state.
  await page.waitForTimeout(200)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })

// A day some years from now, as a date input takes it.
function yearsAhead(years: number): string {
  const day = new Date()
  day.setUTCFullYear(day.getUTCFullYear() + years)
  return day.toISOString().slice(0, 10)
}

// Spec 0013, the happy path (AC-2, AC-3, AC-5 to AC-7, AC-10, AC-11, AC-16): the leader finds a
// teacher, fills in each section, sees the first aid warning, records the approval and the
// warning goes, on a phone.
test('a faglig leder keeps a teacher card on a phone', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere`)
  await expect(
    page.getByRole('heading', { name: 'Lærere', level: 1 }),
  ).toBeVisible()
  await noAxeViolations(page)

  await page.getByLabel('Søk', { exact: true }).fill('ingen slik person')
  await page.getByRole('button', { name: 'Søk' }).click()
  await expect(page.getByText('Ingen lærere passer søket.')).toBeVisible()
  await page.getByLabel('Søk', { exact: true }).fill('kari')
  await page.getByRole('button', { name: 'Søk' }).click()
  await expect(page).toHaveURL(/sok=kari/)
  await page.getByRole('link', { name: 'Kari Nordmann' }).click()
  await expect(
    page.getByRole('heading', { name: 'Kari Nordmann', level: 1 }),
  ).toBeVisible()
  await noAxeViolations(page)

  const contact = section(page, 'Kontakt')
  await contact.getByRole('button', { name: 'Endre' }).click()
  await contact.getByLabel('Mobil').fill('1234')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('Ugyldig telefonnummer')).toBeVisible()
  await contact.getByLabel('Mobil').fill('912 34 567')
  await contact.getByLabel('Læreren kan endre egen kontaktinfo').check()
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('91234567')).toBeVisible()

  const employment = section(page, 'Ansettelse')
  await employment.getByRole('button', { name: 'Endre' }).click()
  await employment.getByLabel('Ansatt fra').fill('2020-08-01')
  await employment.getByRole('button', { name: 'Lagre' }).click()
  await expect(employment.getByText('Fra 1. august 2020')).toBeVisible()

  const health = section(page, 'Helseattest')
  await health.getByRole('button', { name: 'Endre' }).click()
  await health.getByLabel('Gyldig til').fill(yearsAhead(5))
  await health.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    health.getByRole('button', { name: 'Fjern datoen' }),
  ).toBeVisible()

  const teaching = section(page, 'Undervisning')
  await teaching.getByRole('button', { name: 'Endre' }).click()
  await teaching.getByLabel('Underviser på trafikalt grunnkurs (TGK)').check()
  await teaching.getByLabel('Underviser i førstehjelp').check()
  await teaching.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    teaching.getByText(/instruktørgodkjenning fra Norsk Førstehjelpsråd/),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Legg til kompetanse' }).click()
  const dialog = page.getByRole('dialog', { name: 'Legg til kompetanse' })
  await dialog.getByLabel('Type').selectOption({
    label: 'Instruktørgodkjenning i førstehjelp (Norsk Førstehjelpsråd)',
  })
  await dialog.getByLabel('Gyldig fra').fill('2024-01-15')
  await dialog.getByLabel('Gyldig til').fill(yearsAhead(2))
  await noAxeViolations(page)
  await dialog.getByRole('button', { name: 'Lagre' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    teaching.getByText(/instruktørgodkjenning fra Norsk Førstehjelpsråd/),
  ).toHaveCount(0)
  await expect(
    page.getByText('Fra 15. januar 2024', { exact: false }),
  ).toBeVisible()

  await open(page, `/s/${school.slug}/laerere`)
  await expect(page.getByText('TGK', { exact: true })).toBeVisible()
  await expect(page.getByText('Førstehjelp', { exact: true })).toBeVisible()
  await context.close()
})

// The self path (AC-1, AC-4, AC-6): the teacher sees their own card through "Mitt lærerkort",
// with no "Endre" until the leader allows the contact, then changes their mobile. The list is not
// theirs to open.
test('a teacher opens their own card and changes their mobile once allowed', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  await data.member({ schoolId: school.id, userId: leader.userId })
  const teacher = await data.account()
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Ola',
    familyName: 'Lærer',
  })
  const own = await signedInContext(browser, baseURL ?? '', teacher)
  await open(own.page, `/s/${school.slug}/innboks`)
  await own.page.getByRole('link', { name: 'Mitt lærerkort' }).first().click()
  await expect(
    own.page.getByRole('heading', { name: 'Ola Lærer', level: 1 }),
  ).toBeVisible()
  await expect(own.page.getByRole('button', { name: 'Endre' })).toHaveCount(0)
  await noAxeViolations(own.page)

  const leaderContext = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const leaderPage = await leaderContext.newPage()
  await open(leaderPage, `/s/${school.slug}/laerere/${teacherId}`)
  const leaderContact = section(leaderPage, 'Kontakt')
  await leaderContact.getByRole('button', { name: 'Endre' }).click()
  await leaderContact.getByLabel('Læreren kan endre egen kontaktinfo').check()
  await leaderContact.getByRole('button', { name: 'Lagre' }).click()
  await expect(leaderContact.getByText('Ja', { exact: true })).toBeVisible()
  await leaderContext.close()

  await open(own.page, `/s/${school.slug}/mitt-laererkort`)
  const contact = section(own.page, 'Kontakt')
  await expect(own.page.getByRole('button', { name: 'Endre' })).toHaveCount(1)
  await contact.getByRole('button', { name: 'Endre' }).click()
  await expect(
    contact.getByLabel('Læreren kan endre egen kontaktinfo'),
  ).toHaveCount(0)
  await contact.getByLabel('Mobil').fill('+47 900 00 000')
  await contact.getByRole('button', { name: 'Lagre' }).click()
  await expect(contact.getByText('+4790000000')).toBeVisible()

  await open(own.page, `/s/${school.slug}/laerere`)
  await expect(
    own.page.getByRole('heading', { name: 'Fant ikke siden' }),
  ).toBeVisible()
  await own.context.close()
})
