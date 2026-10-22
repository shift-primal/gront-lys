import AxeBuilder from '@axe-core/playwright'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import type { Page } from '@playwright/test'
import {
  expect,
  freshIp,
  open,
  signedInContext,
  signInWithForm,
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

// No sideways scrolling at 390px (AC-14).
async function fitsTheWidth(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

// The log is rows (spec 0032, AC-11), one list item per entry.
const logTable = (page: Page) =>
  page.getByRole('list', { name: 'Hendelser i skolen' })

// Spec 0016, the happy path (AC-1, AC-4 to AC-6, AC-14): the leader opens the school and a
// teacher's card, then "Logg" shows both reads and its own opening with the leader's name and
// role; the filters narrow it, "Til" before "Fra" says so, and paging keeps the filters.
test('the faglig leder reads and filters the school log', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: account.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  const teacher = await data.account()
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  // Enough older entries for a second page, one a day back from three weeks ago.
  const from = addDays(osloDay(new Date()), -21)
  await data.auditEntries({
    schoolId: school.id,
    memberId: leaderId,
    count: 60,
    from,
  })

  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
  )
  await open(page, `/s/${school.slug}/laerere/${teacherId}`)
  await expect(
    page.getByRole('heading', { name: 'Kari Nordmann', level: 1 }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Logg', exact: true }).first().click()
  await expect(
    page.getByRole('heading', { name: 'Logg', level: 1 }),
  ).toBeVisible()
  await expect(
    page.getByText('Den brukes ikke til å overvåke ansatte.', { exact: false }),
  ).toBeVisible()
  // AC-10: changes go at five years, reads at one, with the day the oldest read goes.
  await expect(
    page.getByText(
      'Oppføringer om at noen åpnet skolen, loggen eller et lærerkort, slettes når de er ett år gamle. Den eldste er fra',
      { exact: false },
    ),
  ).toBeVisible()

  const rows = logTable(page).getByRole('listitem')
  const viewed = rows.filter({ hasText: 'Åpnet loggen' })
  await expect(viewed).toHaveCount(1)
  await expect(viewed).toContainText('Liv Leder, faglig leder')
  const card = rows.filter({ hasText: 'Åpnet lærerkortet' })
  await expect(card).toHaveCount(1)
  await expect(card.getByRole('link', { name: 'Kari Nordmann' })).toBeVisible()
  await expect(rows.filter({ hasText: 'Åpnet skolen' }).first()).toBeVisible()
  await noAxeViolations(page)

  // "Person": only the entries about Kari. The filter keeps focus while the log reloads.
  const person = page.getByLabel('Person')
  await person.focus()
  await person.selectOption({ label: 'Kari Nordmann' })
  await expect(page).toHaveURL(new RegExp(`person=${teacherId}`))
  await expect(rows.filter({ hasText: 'Åpnet' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'Åpnet lærerkortet' })).toHaveCount(1)
  await expect(person).toBeFocused()

  // "Til" before "Fra" says so and lists nothing.
  await page.getByLabel('Fra').fill(addDays(from, 4))
  await page.getByLabel('Til').fill(from)
  await expect(
    page.getByText('Til-datoen kan ikke være før fra-datoen.'),
  ).toBeVisible()
  await expect(logTable(page)).toHaveCount(0)

  // A filter with no match offers "Nullstill filter", which clears every filter.
  await page.getByLabel('Til').fill(addDays(from, 5))
  await expect(
    page.getByText('Ingen oppføringer passer filteret.'),
  ).toBeVisible()
  await noAxeViolations(page)
  await page.getByRole('link', { name: 'Nullstill filter' }).click()
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/logg$`))

  // "Område" and the dates: the leader's older openings only, two Oslo days of them.
  await page.getByLabel('Område').selectOption({ label: 'Innsyn og tilgang' })
  await page.getByLabel('Fra').fill(addDays(from, -2))
  await page.getByLabel('Til').fill(addDays(from, -1))
  await expect(page).toHaveURL(/omrade=access/)
  await expect(rows.filter({ hasText: 'Åpnet skolen' })).toHaveCount(2)

  // Paging keeps the filters: the access area alone has more than 50 entries.
  await page.getByLabel('Fra').fill('')
  await page.getByLabel('Til').fill('')
  await expect(rows.filter({ hasText: 'Åpnet' })).toHaveCount(50)
  await page.getByRole('link', { name: 'Eldre' }).click()
  await expect(page).toHaveURL(/omrade=access.*side=|side=.*omrade=access/)
  await expect(rows.filter({ hasText: 'Åpnet' }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Nyere' })).toBeVisible()
  // Paging and filtering record no second opening of the log (AC-6).
  await open(page, `/s/${school.slug}/logg?omrade=access`)
  await expect(rows.filter({ hasText: 'Åpnet loggen' })).toHaveCount(1)
  await context.close()
})

// AC-14: the log at 390px reads as stacked entries with no sideways scrolling.
test('the school log works on a phone', async ({ browser, baseURL, data }) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
    { viewport: { width: 390, height: 844 } },
  )
  await open(page, `/s/${school.slug}/logg`)
  await expect(
    page.getByRole('heading', { name: 'Logg', level: 1 }),
  ).toBeVisible()
  await expect(page.getByText('Åpnet loggen')).toBeVisible()
  await fitsTheWidth(page)
  await noAxeViolations(page)
  await context.close()
})

// AC-7: anyone but the active faglig leder gets the not found page, and no "Logg" in the nav.
test('a teacher gets not found on the school log', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({
    schoolId: school.id,
    userId: account.userId,
    role: 'teacher',
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    account,
  )
  await open(page, `/s/${school.slug}/i-dag`)
  await expect(
    page.getByRole('link', { name: 'Logg', exact: true }),
  ).toHaveCount(0)
  await open(page, `/s/${school.slug}/logg`)
  await expect(
    page.getByRole('heading', { name: 'Logg', level: 1 }),
  ).toHaveCount(0)
  await expect(
    page.getByText('Fant ikke siden', { exact: false }),
  ).toBeVisible()
  await context.close()
})

// AC-11: a failed sign in and the sign in after it, with the IP, on the account's own /konto;
// another account's events never show.
test('a person sees their own sign ins on /konto', async ({
  browser,
  baseURL,
  data,
}) => {
  const account = await data.account()
  const other = await data.account()
  const school = await data.school()
  await data.member({
    schoolId: school.id,
    userId: account.userId,
    role: 'teacher',
  })
  await data.member({
    schoolId: school.id,
    userId: other.userId,
    role: 'teacher',
  })
  const ip = freshIp()
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    extraHTTPHeaders: { 'x-real-ip': ip },
  })
  const page = await context.newPage()
  // The other account signs in elsewhere first.
  const elsewhere = await signedInContext(browser, baseURL ?? '', other)
  await elsewhere.context.close()

  await open(page, '/logg-inn')
  await signInWithForm(page, { ...account, password: 'feil-passord-her' })
  await expect(page.getByRole('alert')).toHaveText('Feil e-post eller passord')
  await signInWithForm(page, account)
  await page.waitForURL((url) => !url.pathname.startsWith('/logg-inn'))

  await open(page, '/konto')
  const events = page.getByRole('list', { name: 'Hendelser på kontoen din' })
  await expect(
    page.getByRole('heading', { name: 'Hendelser på kontoen' }),
  ).toBeVisible()
  const rows = events.getByRole('listitem')
  await expect(rows.filter({ hasText: 'Logget inn' })).toHaveCount(1)
  const failed = rows.filter({ hasText: 'Mislykket innlogging: feil passord' })
  await expect(failed).toHaveCount(1)
  await expect(failed).toContainText(ip)
  // Two rows of events: nothing of the other account.
  await expect(rows).toHaveCount(2)
  await noAxeViolations(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await fitsTheWidth(page)
  await noAxeViolations(page)
  await context.close()
})
