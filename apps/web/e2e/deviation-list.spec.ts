import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, open, signedInContext, test } from './support/fixtures'

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }

async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

async function report(
  page: Page,
  base: string,
  input: { kind: string; title: string; severity?: string },
) {
  await open(page, `${base}/meld-avvik`)
  await page.getByLabel('Hva slags avvik?').selectOption({ label: input.kind })
  await page.getByLabel('Kort tittel').fill(input.title)
  await page.getByLabel('Hva skjedde?').fill('Elev E-4821 var med.')
  if (input.severity) {
    await page
      .getByLabel('Hvor alvorlig er det?')
      .selectOption({ label: input.severity })
  }
  await page.getByRole('button', { name: 'Meld avvik' }).click()
  await page.waitForURL(/\/sak\/AVV-\d+$/)
}

// Spec 0018, AC-13 to AC-16: the leader finds every deviation and filters them; a teacher sees
// only their own, as cards at 390px; an empty school says so.
test('the deviation list filters in the URL, shows a teacher only theirs, and has an empty state', async ({
  browser,
  baseURL,
  data,
}) => {
  test.slow()
  const school = await data.school()
  const quiet = await data.school()
  const leader = await data.account()
  const teacher = await data.account()
  await data.member({
    schoolId: school.id,
    userId: leader.userId,
    givenName: 'Liv',
    familyName: 'Leder',
  })
  await data.member({ schoolId: quiet.id, userId: leader.userId })
  await data.member({
    schoolId: school.id,
    userId: teacher.userId,
    role: 'teacher',
    givenName: 'Tor',
    familyName: 'Lærer',
  })
  const base = `/s/${school.slug}`

  const asTeacher = await signedInContext(browser, baseURL ?? '', teacher, {
    viewport: phone,
  })
  await report(asTeacher.page, base, {
    kind: 'Nestenulykke',
    title: 'Bremset for sent',
    severity: 'Høy',
  })

  const asLeader = await signedInContext(browser, baseURL ?? '', leader, {
    viewport: desktop,
  })
  const page = asLeader.page
  await report(page, base, { kind: 'Utstyr i stykker', title: 'Speil løst' })

  // Avvik is in the main menu, and lists both, newest first, with who reported.
  await open(page, `${base}/innboks`)
  await page
    .getByRole('navigation', { name: 'Hovedmeny' })
    .getByRole('link', { name: 'Avvik', exact: true })
    .click()
  await page.waitForURL(`**${base}/avvik`)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Avvik' }),
  ).toBeVisible()
  const table = page.getByRole('table', { name: 'Avvik, de nyeste først' })
  const rows = table.getByRole('row')
  // The header row, then AVV-2 and AVV-1.
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText('AVV-2')
  await expect(rows.nth(1)).toContainText('Utstyr i stykker')
  await expect(rows.nth(1)).toContainText('Ikke satt')
  await expect(rows.nth(2)).toContainText('Bremset for sent')
  await expect(rows.nth(2)).toContainText('Tor Lærer')
  await expect(rows.nth(2)).toContainText('Liv Leder')
  await expect(rows.nth(2)).toContainText('I dag')
  await expect(rows.nth(2)).toContainText('Uten klasse')
  expect(await axeViolations(page), 'axe on the list').toEqual([])
  expect(await sideways(page), 'horizontal page scroll').toBeLessThanOrEqual(0)

  // A category filter lives in the URL and runs on the server.
  await page.getByLabel('Hva slags').focus()
  await page.getByLabel('Hva slags').selectOption({ label: 'Nestenulykke' })
  await expect(page).toHaveURL(/category=near_miss/)
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toContainText('AVV-1')
  // The page is not remounted by a filter change, so a keyboard user stays on the filter.
  await expect(page.getByLabel('Hva slags')).toBeFocused()

  // Levels repeat in the URL; one that matches nothing says so, and the reset brings all back.
  await page.getByRole('button', { name: 'Kritisk' }).click()
  await expect(page).toHaveURL(/severity=critical/)
  await expect(page.getByText('Ingen avvik passer filteret.')).toBeVisible()
  await page.getByRole('button', { name: 'Høy' }).click()
  await expect(page).toHaveURL(/severity=high&severity=critical/)
  await expect(rows).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Høy' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // A reload keeps the filter.
  await page.reload()
  await page.waitForFunction(() => !('$_TSR' in window))
  await expect(rows).toHaveCount(2)
  await expect(page.getByLabel('Hva slags')).toHaveValue('near_miss')
  await page.getByRole('button', { name: 'Alle', exact: true }).click()
  await expect(page).not.toHaveURL(/severity/)
  await expect(rows).toHaveCount(2)
  await page.getByLabel('Status').selectOption({ label: 'Lukket' })
  await expect(page.getByText('Ingen avvik passer filteret.')).toBeVisible()
  expect(await axeViolations(page), 'axe on the filter empty state').toEqual([])
  await page.getByRole('link', { name: 'Nullstill filter' }).click()
  await expect(page).toHaveURL(new RegExp(`${base}/avvik$`))
  await expect(rows).toHaveCount(3)

  // A value the list does not know falls back to the default, never an error page.
  await open(page, `${base}/avvik?status=gammel&severity=enorm&class=ZZ9`)
  await expect(rows).toHaveCount(3)
  await expect(page.getByLabel('Status')).toHaveValue('open')

  // A school with no deviation says so, and offers the report.
  await open(page, `/s/${quiet.slug}/avvik`)
  await expect(page.getByText('Ingen avvik er meldt ennå.')).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Meld avvik' }),
  ).toBeVisible()
  expect(await axeViolations(page), 'axe on the empty school').toEqual([])
  await asLeader.context.close()

  // At 390px the teacher sees only their own case, as a card with the five values.
  const tp = asTeacher.page
  await open(tp, `${base}/avvik`)
  const cards = tp.getByRole('table', { name: 'Avvik, de nyeste først' })
  // The header row is hidden on a phone, so the one card is the only row.
  await expect(cards.getByRole('row')).toHaveCount(1)
  const card = cards.getByRole('row').first()
  await expect(card.getByRole('link', { name: 'AVV-1' })).toBeVisible()
  await expect(card.getByText('Bremset for sent')).toBeVisible()
  await expect(card.getByText('Høy')).toBeVisible()
  await expect(card.getByText('Liv Leder')).toBeVisible()
  // The columns the card leaves out.
  await expect(card.getByText('Nestenulykke')).toBeHidden()
  await expect(card.getByText('Tor Lærer')).toBeHidden()
  await expect(tp.getByText('AVV-2')).toHaveCount(0)
  expect(await axeViolations(tp), 'axe on the phone list').toEqual([])
  expect(await sideways(tp), 'horizontal page scroll').toBeLessThanOrEqual(0)
  await asTeacher.context.close()
})
