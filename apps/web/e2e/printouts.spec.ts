import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, freshIp, open, test } from './support/fixtures'
import { settled } from './support/settled'

async function noAxeViolations(page: Page) {
  await settled(page)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

const osloToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(
    new Date(),
  )

// Spec 0036, milestone 1: on a phone, the faglig leder downloads the year's annual plan as a PDF
// with a native form post; the refusals answer as AC-2 says.
test('the faglig leder downloads the annual plan as a PDF on a phone', async ({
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
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const today = osloToday()
  const year = Number(today.slice(0, 4))
  await data.planLine({
    schoolId: school.id,
    year,
    memberId: teacherId,
    topic: 'Kjøring i by',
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
  const button = page.getByRole('button', { name: 'Last ned PDF' })
  await expect(button).toBeVisible()
  await expect(
    page.getByText(
      'PDF-en kan inneholde personopplysninger. Del den bare med Statens vegvesen eller andre som skal ha den.',
    ),
  ).toBeVisible()
  await noAxeViolations(page)

  const download = page.waitForEvent('download')
  await button.click()
  const file = await download
  expect(file.suggestedFilename()).toBe(
    `${school.slug}-arsplan-${year}-${today}.pdf`,
  )
  const path = await file.path()
  const bytes = await readFile(path)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  // The page stays where it was.
  await expect(button).toBeVisible()

  // A throttled or failed printout comes back to the page with its notice (AC-2).
  await open(page, `/s/${school.slug}/arsplan?ar=${year}&utskrift=for-mange`)
  await expect(
    page.getByText(
      'For mange utskrifter på kort tid. Prøv igjen om noen minutter.',
    ),
  ).toBeVisible()
  await noAxeViolations(page)
  await open(page, `/s/${school.slug}/arsplan?ar=${year}&utskrift=feil`)
  await expect(
    page.getByText('Vi fikk ikke laget PDF-en. Prøv igjen.'),
  ).toBeVisible()

  // A form from another site, a GET, and a year without a plan answer as AC-1 and AC-2 say.
  const route = `/s/${school.slug}/utskrift/arsplan`
  const foreign = await page.request.post(route, {
    form: { ar: String(year) },
    headers: { origin: 'https://evil.example' },
    maxRedirects: 0,
  })
  expect(foreign.status()).toBe(404)
  expect(foreign.headers()['content-type']).toContain('text/html')
  const noPlan = await page.request.post(route, {
    form: { ar: String(year - 1) },
    headers: { origin: baseURL ?? '' },
    maxRedirects: 0,
  })
  expect(noPlan.status()).toBe(404)
  expect((await page.request.get(route, { maxRedirects: 0 })).status()).toBe(
    405,
  )
  await context.close()

  // Signed out: back to sign in, returning to the plan of that year.
  const signedOut = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const answer = await signedOut.request.post(route, {
    form: { ar: String(year) },
    headers: { origin: baseURL ?? '' },
    maxRedirects: 0,
  })
  expect(answer.status()).toBe(303)
  expect(answer.headers().location).toBe(
    `/logg-inn?til=${encodeURIComponent(`/s/${school.slug}/arsplan?ar=${year}`)}`,
  )
  await signedOut.close()
})
