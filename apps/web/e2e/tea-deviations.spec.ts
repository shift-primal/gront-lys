import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'
import { settled } from './support/settled'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }

async function axeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

// Today and yesterday in Europe/Oslo, as the server reckons them.
function osloDay(at: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(
    at,
  )
}

function dayBefore(day: string): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

// Spec 0021, AC-2 to AC-5: a teacher reports a TEA deviation from the inbox at 390px, the form
// refuses a fødselsnummer and hides the TSK date for training never reported, the receipt names
// the reference, and the case page shows the reporter their report only. The faglig leder sees
// the title without the elevnummer, the four day chip, the deadline's help text and the triage.
test('a teacher reports a TEA deviation, and the faglig leder sees it at triage', async ({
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
  const today = osloDay(new Date())
  const trainingOn = dayBefore(today)
  const [year, month, day] = trainingOn.split('-')
  const title = `Ikke meldt inn, B, ${day}.${month}.${year}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  const page = asTeacher.page
  await open(page, `${base}/innboks`)
  await page.getByRole('link', { name: 'Meld TEA-avvik' }).click()
  await page.waitForURL(`**${base}/tea-avvik/ny`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Meld TEA-avvik' }),
  ).toBeVisible()
  await expect(page.getByLabel('Når ble feilen oppdaget?')).toHaveValue(today)
  expect(await axeViolations(page), 'axe on the form').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // Eleven digits, the length of a fødselsnummer, is refused on the field, not cut short.
  await page.getByLabel('Elevnummer').fill('12345678901')
  await page.getByLabel('Klasse').selectOption({ label: 'Klasse B' })
  await page
    .getByLabel('Hva er feil?')
    .selectOption({ label: 'Ikke meldt inn' })
  // Training never reported has no TSK date to give.
  await expect(
    page.getByLabel('Når ble opplæringen meldt inn i TSK?'),
  ).toHaveCount(0)
  await page.getByLabel('Når ble opplæringen gjennomført?').fill(trainingOn)
  await page
    .getByLabel('Hvor ble feilen oppdaget?')
    .selectOption({ label: 'Ved innmelding' })
  await page.getByRole('button', { name: 'Meld TEA-avvik' }).click()
  await expect(page.getByText('Skriv elevnummeret, bare tall')).toBeVisible()
  expect(await axeViolations(page), 'axe on the errors').toEqual([])

  // By keyboard from here: the right elevnummer, then send.
  await page.getByLabel('Elevnummer').fill('40213')
  await page.getByRole('button', { name: 'Meld TEA-avvik' }).focus()
  await page.keyboard.press('Enter')

  // The receipt, with focus on its heading.
  const receipt = page.getByRole('heading', {
    level: 1,
    name: 'Takk, TEA-avviket er meldt.',
  })
  await expect(receipt).toBeVisible()
  await expect(receipt).toBeFocused()
  await expect(page.getByText('Referanse: TEA-1')).toBeVisible()
  await expect(page.getByText('Faglig leder følger det opp.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the receipt').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // The reporter's case page: their report with the elevnummer, nothing of the handling.
  await page.getByRole('link', { name: 'Åpne TEA-1' }).click()
  await page.waitForURL(`**${base}/sak/TEA-1`)
  const main = page.getByRole('main')
  await expect(
    main.getByRole('heading', { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main.getByRole('heading', { name: 'Meldingen', exact: true }),
  ).toBeVisible()
  await expect(main.getByText('40213')).toBeVisible()
  await expect(
    main.getByRole('heading', { name: 'Vurdering av meldingen' }),
  ).toHaveCount(0)
  expect(await axeViolations(page), 'axe on the reporter’s page').toEqual([])
  await asTeacher.context.close()

  // The faglig leder: the title without the elevnummer in the inbox, the chip and the triage.
  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: phone,
  })
  const lp = asLeader.page
  await open(lp, `${base}/innboks`)
  await expect(lp.getByText(title)).toBeVisible()
  await expect(lp.getByText('40213')).toHaveCount(0)
  await open(lp, `${base}/sak/TEA-1`)
  const lm = lp.getByRole('main')
  await expect(lm.getByText('3 dager igjen')).toBeVisible()
  await expect(lm.getByText('Beregnet fra opplæringsdatoen')).toBeVisible()
  await expect(
    lm.getByText('Det er en tidlig lesning av forskriften', { exact: false }),
  ).toBeVisible()
  await expect(
    lm.getByRole('heading', { name: 'Vurdering av meldingen' }),
  ).toBeVisible()
  await expect(
    lm.getByRole('heading', { name: 'Meldingen', exact: true }),
  ).toBeVisible()
  expect(await axeViolations(lp), 'axe on the leader’s page').toEqual([])
  expect(await sideways(lp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asLeader.context.close()
})
