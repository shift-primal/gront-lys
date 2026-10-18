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

const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })

// Today in Oslo, as a date input takes it.
function today(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(
    new Date(),
  )
}

// Spec 0023 (AC-1, AC-3, AC-5, AC-7, AC-9, AC-14): the board says a teacher has no approval
// period; the leader follows the link to the card, types this year's end (warned on a day that
// is not 31 December), sees the general part owed on the board, records the health delivery and
// the part, and the board has nothing left for the teacher, on a phone. The teacher then reads
// it all on their own card, without a way to change it, on a wide screen.
test('a faglig leder records the approval period, the health delivery and etterutdanning', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  await data.leaderCourse(school.id, leaderId)
  await data.approvalPeriod(school.id, leaderId)
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Nordmann',
  })
  const year = Number(today().slice(0, 4))
  const end = `${year}-12-31`

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(
    page.getByText('Godkjenningsperioden er ikke registrert'),
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Åpne kortet til Kari Nordmann' })
    .click()
  await expect(page).toHaveURL(/#godkjenning$/)

  const approval = section(page, 'Godkjenning og etterutdanning')
  await expect(approval.getByText('Ikke registrert').first()).toBeVisible()
  await approval.getByRole('button', { name: 'Endre' }).click()
  const endField = approval.getByLabel('Godkjenningsperioden slutter')
  await endField.fill(`${year}-12-30`)
  await expect(
    approval.getByText('Godkjenningsperioder slutter vanligvis 31. desember.'),
  ).toBeVisible()
  await endField.fill(end)
  await expect(
    approval.getByText('Godkjenningsperioder slutter vanligvis 31. desember.'),
  ).toHaveCount(0)
  await noAxeViolations(page)
  await approval.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    approval.getByText(
      `Periode: 1. januar ${year - 1} til 31. desember ${year}`,
    ),
  ).toBeVisible()
  await expect(
    approval.getByText(`Frist 31. desember ${year}`).first(),
  ).toBeVisible()

  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(
    page.getByText(
      `Generell del (5 dager) er ikke registrert som fullført. Fristen er 31. desember ${year}`,
    ),
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Åpne kortet til Kari Nordmann' })
    .first()
    .click()

  const health = section(page, 'Helseattest')
  await expect(
    health.getByText(`Leveres mellom 1. juli ${year} og 31. desember ${year}.`),
  ).toBeVisible()
  await health.getByRole('button', { name: 'Endre' }).click()
  await health.getByLabel('Levert til Statens vegvesen').fill(today())
  await health.getByRole('button', { name: 'Lagre' }).click()
  // A delivery before 1 July is outside this period's window.
  await expect(
    health.getByText(
      today() >= `${year}-07-01`
        ? 'Levert for denne perioden'
        : 'Gjelder ikke denne perioden',
    ),
  ).toBeVisible()

  await approval.getByRole('button', { name: 'Registrer fullført del' }).click()
  const add = page.getByRole('dialog', { name: 'Registrer fullført del' })
  await expect(add.getByLabel('Del')).toHaveValue('general')
  await add.getByLabel('Fullført dato').fill(today())
  await noAxeViolations(page)
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()
  await expect(approval.getByText(/^Fullført /).first()).toBeVisible()

  // The same part on the same day twice is refused (AC-5).
  await approval.getByRole('button', { name: 'Registrer fullført del' }).click()
  await add.getByLabel('Fullført dato').fill(today())
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(
    add.getByText('Denne delen er allerede registrert på denne datoen.'),
  ).toBeVisible()
  await add.getByRole('button', { name: 'Avbryt' }).click()

  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(
    page.getByText(/Generell del \(5 dager\) er ikke registrert/),
  ).toHaveCount(0)
  if (today() >= `${year}-07-01`) {
    await expect(page.getByText('Ingen mangler hos lærerne.')).toBeVisible()
  }
  await context.close()

  const own = await signedInContext(browser, baseURL ?? '', teacher)
  await own.page.setViewportSize({ width: 1280, height: 900 })
  await open(own.page, `/s/${school.slug}/mitt-laererkort`)
  const mine = section(own.page, 'Godkjenning og etterutdanning')
  await expect(
    mine.getByText(`Periode: 1. januar ${year - 1} til 31. desember ${year}`),
  ).toBeVisible()
  await expect(mine.getByText('Generell del (5 dager)')).toBeVisible()
  await expect(
    own.page.getByRole('button', { name: 'Registrer fullført del' }),
  ).toHaveCount(0)
  await expect(mine.getByRole('button', { name: 'Fjern' })).toHaveCount(0)
  await noAxeViolations(own.page)
  await own.context.close()
})

// AC-14: a teacher opening a colleague's card sees no approval period, health or etterutdanning.
test('a teacher never sees a colleague’s approval period', async ({
  browser,
  baseURL,
  leader,
  data,
}) => {
  const school = await data.school()
  const leaderId = await data.member({
    schoolId: school.id,
    userId: leader.userId,
  })
  await data.approvalPeriod(school.id, leaderId)
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  const own = await signedInContext(browser, baseURL ?? '', teacher)
  await open(own.page, `/s/${school.slug}/laerere/${leaderId}`)
  await expect(
    own.page.getByRole('region', { name: 'Godkjenning og etterutdanning' }),
  ).toHaveCount(0)
  await own.context.close()
})
