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

// Spec 0030 (AC-2 to AC-10, AC-12): the leader opens "Godkjenninger", sees the teacher's
// expired B and the C the school does not offer, confirms B from the cell, finds the same check on
// the teacher card, and sorts the teacher list by regodkjenning; at 1280 and 390px.
test('a faglig leder checks and confirms approvals from the matrix', async ({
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
  await data.approvalPeriod(school.id, leaderId, 3)
  const teacher = await data.account()
  const teacherId = await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Kari',
    familyName: 'Aas',
  })
  await data.approvalPeriod(school.id, teacherId, 1)
  await data.offerClass(school.id, 'B')
  await data.authorisation({
    schoolId: school.id,
    memberId: leaderId,
    code: 'B',
    validUntil: `${new Date().getUTCFullYear() + 3}-12-31`,
  })
  await data.authorisation({
    schoolId: school.id,
    memberId: teacherId,
    code: 'B',
    validUntil: '2025-12-31',
  })
  await data.authorisation({
    schoolId: school.id,
    memberId: teacherId,
    code: 'C',
    validUntil: `${new Date().getUTCFullYear() + 3}-12-31`,
  })
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 1280, height: 900 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere`)
  const tab = page.getByRole('link', { name: 'Godkjenninger' })
  await tab.click()
  await expect(page).toHaveURL(/\/laerere\/godkjenninger$/)
  await expect(tab).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByRole('columnheader', { name: 'Klasse C (tilbys ikke)' }),
  ).toBeVisible()
  const row = page.getByRole('row', { name: /Kari Aas/ })
  await expect(row.getByText(/^Utløpt /)).toBeVisible()
  await expect(row.getByText(/^Gyldig til /)).toBeVisible()
  await noAxeViolations(page)

  await row
    .getByRole('button', { name: 'Bekreft på nytt Klasse B for Kari Aas' })
    .click()
  const confirm = page.getByRole('dialog', { name: 'Bekreft Klasse B' })
  await confirm.getByLabel('Sett hos Statens vegvesen (TSK)').check()
  await confirm
    .getByLabel('Gyldig til')
    .fill(`${new Date().getUTCFullYear() + 4}-12-31`)
  await confirm
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await confirm.getByRole('button', { name: 'Lagre' }).click()
  await expect(confirm).toBeHidden()
  await expect(row.getByText(/^Utløpt /)).toHaveCount(0)
  await expect(row.getByText(/^Gyldig til /)).toHaveCount(2)

  // The same row on the card (AC-8).
  await row.getByRole('link', { name: 'Kari Aas' }).click()
  await expect(page).toHaveURL(new RegExp(`/laerere/${teacherId}`))
  const section = page.locator('#klassegodkjenninger')
  await expect(
    section.getByText(new RegExp(`${new Date().getUTCFullYear() + 4}`)).first(),
  ).toBeVisible()

  // The teacher list by regodkjenning, soonest first (AC-10).
  await open(page, `/s/${school.slug}/laerere`)
  await page.getByLabel('Sorter etter').selectOption('period')
  await expect(page).toHaveURL(/sorter=regodkjenning/)
  await expect(page.getByRole('row').nth(1)).toContainText('Kari Aas')
  await noAxeViolations(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, `/s/${school.slug}/laerere/godkjenninger`)
  await expect(page.getByRole('link', { name: 'Kari Aas' })).toBeVisible()
  await noAxeViolations(page)
  await context.close()
})

// AC-1: a teacher gets the not found page.
test('the matrix is the faglig leder’s alone', async ({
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
  await open(page, `/s/${school.slug}/laerere/godkjenninger`)
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Lærere')
  await expect(page.getByRole('table')).toHaveCount(0)
  await context.close()
})
