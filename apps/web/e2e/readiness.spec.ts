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

// Spec 0022 (AC-3, AC-5, AC-7, AC-9, AC-10, AC-13): the leader sees B "Må fikses" because their
// own B authorisation ran out, confirms it on the board, sets the TEA date there too, and the
// class and Innboks turn ready, on a phone.
test('a faglig leder gets the school ready from the Klasser tab', async ({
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
  // Far enough ahead that nothing is owed yet (spec 0023).
  await data.approvalPeriod(school.id, leaderId)
  await data.offerClass(school.id, 'B')
  await data.authorisation({
    schoolId: school.id,
    memberId: leaderId,
    code: 'B',
    validUntil: '2025-12-31',
  })
  // Nothing to tell Statens vegvesen (spec 0038), so the school's own row stays away.
  await data.startChangeNotice(school.id, leaderId)
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    storageState: leader.storageState,
    extraHTTPHeaders: { 'x-real-ip': freshIp() },
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await open(page, `/s/${school.slug}/laerere`)
  // The class and the leader's own row are red.
  const tab = page.getByRole('link', { name: 'Klasser, 2 må fikses' })
  await expect(tab).toBeVisible()
  await tab.click()
  await expect(page).toHaveURL(/\/laerere\/klasser$/)
  await expect(tab).toHaveAttribute('aria-current', 'page')
  const row = page.getByRole('row', { name: /Klasse B/ })
  await expect(row.getByText('Må fikses', { exact: true })).toBeVisible()
  await expect(
    row.getByText(
      'Ingen faglig leder eller medansvarlig med gyldig godkjenning i Klasse B',
    ),
  ).toBeVisible()
  await row.getByText('Hvorfor?').first().click()
  await expect(row.getByText(/§ 6-6 \(1\) j/)).toBeVisible()
  await noAxeViolations(page)

  await row
    .getByRole('button', { name: 'Registrer kontroll av Klasse B' })
    .click()
  const confirm = page.getByRole('dialog', {
    name: 'Kontroll av godkjenningen i Klasse B',
  })
  await confirm.getByLabel('Sett hos Statens vegvesen (TSK)').check()
  await confirm
    .getByLabel('Gyldig til')
    .fill(`${new Date().getUTCFullYear() + 3}-12-31`)
  await confirm
    .getByLabel(
      'Jeg har kontrollert at godkjenningen gjelder for klassen og godkjenningsperioden',
    )
    .check()
  await noAxeViolations(page)
  await confirm.getByRole('button', { name: 'Lagre' }).click()
  await expect(confirm).toBeHidden()
  await expect(row.getByText('Bør sjekkes', { exact: true })).toBeVisible()
  await expect(page.getByText('Ingen mangler hos lærerne.')).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Klasser', exact: true }),
  ).toBeVisible()

  await row.getByRole('button', { name: 'Sett i TEA' }).click()
  const tea = page.getByRole('dialog', { name: 'Sett i TEA: Klasse B' })
  await tea.getByRole('button', { name: 'Lagre' }).click()
  await expect(tea).toBeHidden()
  await expect(row.getByText('Klar', { exact: true })).toBeVisible()
  await noAxeViolations(page)

  // I dag's band counts no gap any more and offers no fix (spec 0032, AC-9).
  await open(page, `/s/${school.slug}/i-dag`)
  await expect(page.getByText('I orden', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('link', { name: /hos lærere og klasser/ }),
  ).toHaveCount(0)
  await context.close()
})

// AC-1: a teacher has no tab, no board and no Innboks line.
test('the board is the faglig leder’s alone', async ({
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
  await open(page, `/s/${school.slug}/i-dag`)
  await expect(
    page.getByRole('heading', { name: 'I dag', level: 1 }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /hos lærere og klasser/ }),
  ).toHaveCount(0)
  await open(page, `/s/${school.slug}/laerere/klasser`)
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Lærere')
  await context.close()
})
