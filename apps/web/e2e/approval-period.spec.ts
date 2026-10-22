import AxeBuilder from '@axe-core/playwright'
import { periodStart } from '@gront-lys/core/people'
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

// A YYYY-MM-DD day as the app writes it, such as 1. januar 2025.
function long(value: string): string {
  return new Intl.DateTimeFormat('nb-NO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`))
}

// Spec 0023 (AC-1, AC-3, AC-5, AC-7, AC-9, AC-14): the board says a teacher has no approval
// period; the leader follows the link to the card, types this year's end (the start fills in,
// and a day that is not 31 December is warned), sees the general part owed on the board and the
// health window on the card, records the part, and the board has only the health reminder left
// for the teacher, on a phone. The teacher then reads it all on their own card, without a way to
// change it, on a wide screen.
test('a faglig leder records the approval period and etterutdanning', async ({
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
  // A first period starts the year before its end, a later one (from 2031) five years back (AC-2).
  const period = `Periode: ${long(periodStart(end))} til 31. desember ${year}`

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
  await endField.fill(end)
  // The end fills in the start (AC-1).
  await expect(approval.getByLabel('Godkjenningsperioden startet')).toHaveValue(
    periodStart(end),
  )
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
  await expect(approval.getByText(period)).toBeVisible()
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

  // The health window, with nothing to record (AC-3, AC-17).
  await expect(
    approval.getByText(
      `Helseattesten leveres til Statens vegvesen mellom 1. juli ${year} og 31. desember ${year}.`,
    ),
  ).toBeVisible()
  await expect(approval.getByLabel('Levert til Statens vegvesen')).toHaveCount(
    0,
  )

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
  // From 1 July the board reminds about the health certificate until the period ends (AC-13).
  await expect(
    today() >= `${year}-07-01`
      ? page.getByText(
          `Helseattesten skal leveres til Statens vegvesen innen 31. desember ${year}`,
        )
      : page.getByText('Ingen mangler hos lærerne.'),
  ).toBeVisible()
  await context.close()

  const own = await signedInContext(browser, baseURL ?? '', teacher)
  await own.page.setViewportSize({ width: 1280, height: 900 })
  await open(own.page, `/s/${school.slug}/mitt-laererkort`)
  const mine = section(own.page, 'Godkjenning og etterutdanning')
  // Every section of the card opens folded (spec 0032, AC-17).
  await mine
    .getByRole('button', { name: 'Godkjenning og etterutdanning' })
    .click()
  await expect(mine.getByText(period)).toBeVisible()
  await expect(mine.getByText('Generell del (5 dager)')).toBeVisible()
  await expect(
    own.page.getByRole('button', { name: 'Registrer fullført del' }),
  ).toHaveCount(0)
  await expect(mine.getByRole('button', { name: 'Fjern' })).toHaveCount(0)
  await noAxeViolations(own.page)
  await own.context.close()
})

// AC-8, AC-13, AC-6 and AC-1: a period that ended last year asks on the board whether the person
// was approved again; on the card the leader removes a part registered by mistake, cancels
// removing the period (the dates stay), then removes it.
test('a faglig leder sees an ended period in red and removes it', async ({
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
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
  })
  await data.approvalPeriod(school.id, teacherId, -1)
  const ended = `${new Date().getUTCFullYear() - 1}-12-31`

  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(
    page.getByText(
      `Perioden sluttet ${long(ended)}. Sjekk på Din side hos Statens vegvesen at personen er regodkjent, og registrer den nye perioden.`,
    ),
  ).toBeVisible()

  await open(page, `/s/${school.slug}/laerere/${teacherId}`)
  const approval = section(page, 'Godkjenning og etterutdanning')
  await approval
    .getByRole('button', { name: 'Godkjenning og etterutdanning' })
    .click()
  await approval.getByRole('button', { name: 'Registrer fullført del' }).click()
  const add = page.getByRole('dialog', { name: 'Registrer fullført del' })
  await add.getByLabel('Fullført dato').fill(`${ended.slice(0, 4)}-06-01`)
  await add.getByRole('button', { name: 'Lagre' }).click()
  await expect(add).toBeHidden()
  await approval.getByRole('button', { name: /^Fjern Generell del/ }).click()
  const removePart = page.getByRole('dialog', {
    name: 'Fjerne denne registreringen?',
  })
  await removePart.getByRole('button', { name: 'Fjern' }).click()
  await expect(removePart).toBeHidden()
  await expect(approval.getByText(/^Fullført /)).toHaveCount(0)

  const clear = page.getByRole('dialog', {
    name: 'Fjerne godkjenningsperioden?',
  })
  await approval.getByRole('button', { name: 'Fjern perioden' }).click()
  await clear.getByRole('button', { name: 'Avbryt' }).click()
  await expect(clear).toBeHidden()
  await approval.getByRole('button', { name: 'Endre' }).click()
  await expect(approval.getByLabel('Godkjenningsperioden slutter')).toHaveValue(
    ended,
  )
  await expect(approval.getByLabel('Godkjenningsperioden startet')).toHaveValue(
    periodStart(ended),
  )
  await approval.getByRole('button', { name: 'Avbryt' }).click()
  await approval.getByRole('button', { name: 'Fjern perioden' }).click()
  await clear.getByRole('button', { name: 'Fjern perioden' }).click()
  await expect(clear).toBeHidden()
  await expect(approval.getByText('Ikke registrert').first()).toBeVisible()
  await context.close()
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
