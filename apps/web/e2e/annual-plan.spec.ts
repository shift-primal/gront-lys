import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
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

// Spec 0025, milestone 1 (AC-1, AC-3, AC-7, AC-13): on a phone, the faglig leder makes this
// year's plan, adds a line for the teacher listed under "Uten linje", records a guidance on it,
// and filters the lines by status.
test('the faglig leder makes the annual plan and records a guidance', async ({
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
  await create
    .getByLabel('Slik gjennomføres veiledning og kontroll')
    .fill('Veiledningssamtale med hver lærer hvert halvår.')
  await noAxeViolations(page)
  await create.getByRole('button', { name: 'Lag årsplan' }).click()
  await expect(create).toBeHidden()
  await expect(page.getByText(/Åpen for endringer til/)).toBeVisible()
  await expect(
    page.getByText('Veiledningssamtale med hver lærer hvert halvår.'),
  ).toBeVisible()

  // "Uten linje" names the teacher and opens "Legg til linje" for them.
  await page
    .getByRole('button', { name: 'Legg til linje for Kari Nordmann' })
    .click()
  const line = page.getByRole('dialog', { name: 'Legg til linje' })
  await expect(line.getByLabel('Lærer')).toHaveValue(/.+/)
  // A required field left empty says so before anything is sent.
  await line.getByRole('button', { name: 'Legg til linje' }).click()
  await expect(line.getByText('Fyll ut dette feltet.').first()).toBeVisible()
  await line.getByRole('combobox', { name: /^Hva/ }).selectOption('both')
  await line.getByLabel('Klasse').selectOption('B')
  await line.getByLabel('Hva det gjelder').fill('Kjøring i by, trinn 3')
  await line.getByLabel('Når').selectOption('first_half')
  await line.getByLabel('Formål').selectOption('routine')
  await noAxeViolations(page)
  await line.getByRole('button', { name: 'Legg til linje' }).click()
  await expect(line).toBeHidden()

  const group = page.getByRole('region', { name: 'Linjene for Kari Nordmann' })
  await expect(group.getByText('Kjøring i by, trinn 3')).toBeVisible()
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
    group.getByText('Gikk gjennom trinn 3 og kjøring i rundkjøring.'),
  ).toBeVisible()
  await expect(group.getByText('Gjennomført', { exact: true })).toBeVisible()
  await noAxeViolations(page)
  await fitsTheWidth(page)

  // The status filter lives in the URL and works on the lines loaded.
  await page.getByLabel('Status').selectOption('forsinket')
  await expect(page).toHaveURL(/status=forsinket/)
  await expect(page.getByText('Ingen linjer passer filteret.')).toBeVisible()
  await page.getByRole('link', { name: 'Vis alle linjer' }).click()
  await expect(group.getByText('Kjøring i by, trinn 3')).toBeVisible()
  await context.close()
})

// A teacher has no "Årsplan" in the menu and gets the not found page (AC-11 waits for "Min plan").
test('the plan page is the faglig leder’s alone for now', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    teacher,
  )
  await open(page, `/s/${school.slug}/innboks`)
  await expect(
    page.getByRole('heading', { name: 'Innboks', level: 1 }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Årsplan' })).toHaveCount(0)
  await open(page, `/s/${school.slug}/arsplan`)
  await expect(
    page.getByRole('heading', { name: 'Fant ikke siden', level: 1 }),
  ).toBeVisible()
  await context.close()
})
