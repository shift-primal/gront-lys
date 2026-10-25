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

// Today and dates around it as Oslo days, so the rows below fall inside Senere whatever the day.
const osloToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(
    new Date(),
  )
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
const monthEnd = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10)
}

// Spec 0034 (AC-1, AC-4, AC-5, AC-6, AC-8): a teacher's lost approval is a row on top of Neste
// that opens their card at the fix, the nav count counts it, and Senere holds the plan's month,
// the lock date and the teacher's health certificate due. On a phone and on a tablet both ways.
// The teacher's own I dag shows her own part (issue 238).
for (const viewport of [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
]) {
  test(`I dag lists what must be fixed and what is coming at ${viewport.width}px`, async ({
    browser,
    baseURL,
    leader,
    data,
  }) => {
    // Two people sign in: the leader, then the teacher on her own I dag.
    test.slow()
    const today = osloToday()
    const year = Number(today.slice(0, 4))
    const school = await data.school()
    const leaderId = await data.member({
      schoolId: school.id,
      userId: leader.userId,
    })
    await data.leaderCourse(school.id, leaderId)
    await data.approvalPeriod(school.id, leaderId)
    // The leader covers B, so the class is fine; Kari's own B ran out.
    await data.offerClass(school.id, 'B')
    await data.authorisation({
      schoolId: school.id,
      memberId: leaderId,
      code: 'B',
      validUntil: `${year + 3}-12-31`,
    })
    const kari = await data.account()
    const kariId = await data.member({
      schoolId: school.id,
      userId: kari.userId,
      role: 'teacher',
      givenName: 'Kari',
      familyName: 'Nordmann',
    })
    await data.authorisation({
      schoolId: school.id,
      memberId: kariId,
      code: 'B',
      validUntil: `${year - 1}-12-31`,
    })
    // Her approval period ends in two months: the health certificate is due.
    await data.approvalPeriod(school.id, kariId, 0, addDays(today, 60))
    const lockOn = [addDays(today, 30), `${year}-12-31`].sort()[0] ?? ''
    await data.planLine({
      schoolId: school.id,
      year,
      memberId: kariId,
      topic: 'Årlig oppfølging',
      periodEnd: monthEnd(today),
      lockOn,
    })

    const context = await browser.newContext({
      baseURL,
      locale: 'nb-NO',
      storageState: leader.storageState,
      extraHTTPHeaders: { 'x-real-ip': freshIp() },
      viewport,
    })
    const page = await context.newPage()
    await open(page, `/s/${school.slug}/i-dag`)
    const neste = page.getByRole('region', { name: 'Neste' })
    const red = neste.getByRole('link', { name: /^Kari Nordmann/ })
    await expect(red).toContainText('Godkjenningen i Klasse B er utløpt')
    await expect(red).toContainText('Må fikses')
    // Kari's row is the only one in Neste, and the nav count says so.
    await expect(neste.getByRole('link')).toHaveCount(1)
    await expect(
      page.getByRole('link', { name: /^I dag ?, 1 venter på deg$/ }),
    ).toHaveCount(1)
    // The band's link speaks only of what should be checked, never of the red row.
    await expect(
      page.getByRole('link', { name: /må fikses hos lærere og klasser/ }),
    ).toHaveCount(0)

    await page.waitForFunction(() => !('$_TSR' in window))
    await page.getByText('Senere', { exact: true }).click()
    const later = page.locator('details').filter({ hasText: 'Senere' })
    await expect(later).toContainText('1 linje i årsplanen innen')
    await expect(later).toContainText(`Årsplanen for ${year} låses`)
    await expect(
      later.getByRole('link', { name: /^Kari Nordmann.*Helseattesten/ }),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true)
    await noAxeViolations(page)

    await red.click()
    await expect(page).toHaveURL(
      new RegExp(`/laerere/${kariId}#klassegodkjenninger$`),
    )
    await expect(
      page.getByRole('heading', { name: 'Kari Nordmann' }).first(),
    ).toBeVisible()
    await context.close()

    // Issue 238: Kari's own I dag says what she is missing and by when. Her period ends within
    // 90 days with the general part not registered, so it is on top of her Neste, counted, and
    // leads to her own card; the health certificate waits in Senere.
    const own = await signedInContext(browser, baseURL ?? '', kari, {
      viewport,
    })
    await open(own.page, `/s/${school.slug}/i-dag`)
    const mine = own.page
      .getByRole('region', { name: 'Neste' })
      .getByRole('link', { name: /^Etterutdanning: Generell del/ })
    await expect(mine).toContainText(
      'Uten den mister du godkjenningen i alle klassene dine',
    )
    await expect(
      own.page.getByRole('link', { name: /^I dag ?, 1 venter på deg$/ }),
    ).toHaveCount(1)
    await own.page.waitForFunction(() => !('$_TSR' in window))
    await own.page.getByText('Senere', { exact: true }).click()
    await expect(
      own.page
        .locator('details')
        .filter({ hasText: 'Senere' })
        .getByRole('link', { name: /^Helseattest/ }),
    ).toBeVisible()
    expect(
      await own.page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true)
    await noAxeViolations(own.page)
    await mine.click()
    await expect(own.page).toHaveURL(/\/mitt-laererkort#godkjenning$/)
    await own.context.close()
  })
}
