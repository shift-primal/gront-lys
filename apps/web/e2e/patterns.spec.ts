import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/styleguide')
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
}

function section(page: Page) {
  return page.getByRole('region', { name: 'Om skolen' })
}

async function choose(page: Page, scenario: string) {
  await page.getByLabel('Hva skal skje ved lagring?').selectOption(scenario)
}

test.describe('Section', () => {
  test('Rediger moves focus to the first field, Lagre saves and focus goes back to Rediger', async ({
    page,
  }) => {
    await open(page)
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    const field = box.getByLabel('Navn på skolen')
    await expect(field).toBeFocused()
    await field.fill('Ny Trafikkskole')
    await box.getByRole('button', { name: 'Lagre' }).click()
    await expect(box.getByRole('status')).toContainText('Lagret')
    await expect(box.getByRole('button', { name: 'Rediger' })).toBeFocused()
    await expect(box).toContainText('Ny Trafikkskole')
    // "Lagret" stays until the next edit begins.
    await page.waitForTimeout(500)
    await expect(box.getByRole('status')).toContainText('Lagret')
    await box.getByRole('button', { name: 'Rediger' }).click()
    await expect(box.getByRole('status')).not.toContainText('Lagret')
  })

  test('Enter in the field saves, Avbryt throws the input away and focus goes back', async ({
    page,
  }) => {
    await open(page)
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    const field = box.getByLabel('Navn på skolen')
    await field.fill('Halvferdig')
    await box.getByRole('button', { name: 'Avbryt' }).click()
    await expect(box.getByRole('button', { name: 'Rediger' })).toBeFocused()
    await expect(box).toContainText('Grønn Trafikkskole')
    await box.getByRole('button', { name: 'Rediger' }).click()
    await field.fill('Lagret med Enter')
    await page.keyboard.press('Enter')
    await expect(box).toContainText('Lagret med Enter')
  })

  test('an error stays inline as an alert and keeps the input', async ({
    page,
  }) => {
    await open(page)
    await choose(page, 'error')
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    await box.getByLabel('Navn på skolen').fill('Mitt forsøk')
    await box.getByRole('button', { name: 'Lagre' }).click()
    await expect(box.getByRole('alert')).toContainText(
      'Kunne ikke lagre. Prøv igjen.',
    )
    await expect(box.getByLabel('Navn på skolen')).toHaveValue('Mitt forsøk')
  })

  test('a conflict keeps the input and offers both actions by keyboard', async ({
    page,
  }) => {
    await open(page)
    await choose(page, 'conflict')
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    await box.getByLabel('Navn på skolen').fill('Min versjon')
    await box.getByRole('button', { name: 'Lagre' }).click()
    await expect(box.getByRole('alert')).toContainText('Noen andre har endret')
    await expect(box.getByLabel('Navn på skolen')).toHaveValue('Min versjon')

    const see = box.getByRole('button', { name: 'Se endringene' })
    await see.focus()
    await page.keyboard.press('Enter')
    await expect(see).toHaveAttribute('aria-expanded', 'true')
    await expect(box).toContainText('Grønt Lys Trafikkskole')
    await expect(box.getByLabel('Navn på skolen')).toHaveValue('Min versjon')

    await box.getByRole('button', { name: 'Behold mine' }).focus()
    await page.keyboard.press('Enter')
    await expect(box.getByRole('status')).toContainText('Lagret')
    await expect(box).toContainText('Min versjon')
  })

  test('Avbryt after a conflict shows the current data', async ({ page }) => {
    await open(page)
    await choose(page, 'conflict')
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    await box.getByLabel('Navn på skolen').fill('Min versjon')
    await box.getByRole('button', { name: 'Lagre' }).click()
    await expect(box.getByRole('alert')).toContainText('Noen andre har endret')
    await box.getByRole('button', { name: 'Avbryt' }).click()
    await expect(box).toContainText('Grønn Trafikkskole')
    await expect(box.getByRole('button', { name: 'Rediger' })).toBeFocused()
  })

  test('leaving the page with unsaved input asks first', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page)
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    await box.getByLabel('Navn på skolen').fill('Ikke lagret')
    await page.getByRole('link', { name: 'Oversikt' }).click()
    const dialog = page.getByRole('dialog', { name: 'Forlate siden?' })
    await expect(dialog).toBeVisible()
    await page.mouse.click(2, 2)
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Bli på siden' }).click()
    await expect(dialog).toBeHidden()
    await expect(page).toHaveURL(/\/styleguide$/)
    await expect(box.getByLabel('Navn på skolen')).toHaveValue('Ikke lagret')

    await page.getByRole('link', { name: 'Oversikt' }).click()
    await dialog.getByRole('button', { name: 'Forlat siden' }).click()
    await expect(page).not.toHaveURL(/\/styleguide$/)
  })

  test('without unsaved input the page is left at once', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page)
    await page.getByRole('link', { name: 'Oversikt' }).click()
    await expect(page).not.toHaveURL(/\/styleguide$/)
  })
})

test.describe('Table', () => {
  const names = ['Navn', 'Status', 'Gyldig til']

  test('below 768px each row is a card with a visible label per value', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const table = page.getByRole('table', { name: 'Lærere og godkjenning' })
    const row = table.locator('tbody tr').first()
    for (const name of names) {
      await expect(row.locator('span', { hasText: name }).first()).toBeVisible()
    }
    await expect(table.locator('thead')).toBeHidden()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('from 768px it is a normal table with column headers and no repeated labels', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page)
    const table = page.getByRole('table', { name: 'Lærere og godkjenning' })
    await expect(table.getByRole('columnheader')).toHaveCount(3)
    await expect(table.getByRole('rowheader').first()).toContainText(
      'Kari Nordmann',
    )
    const hidden = await table
      .locator('tbody td span.md\\:hidden')
      .first()
      .isVisible()
    expect(hidden).toBe(false)
  })
})

test('a badge always shows an icon and words', async ({ page }) => {
  await open(page)
  for (const label of ['Godkjent', 'Utløper snart', 'Utløpt']) {
    const cell = page.getByRole('cell', { name: label, exact: true })
    await expect(cell).toHaveCount(1)
    await expect(cell.locator('svg[aria-hidden="true"]')).toHaveCount(1)
    await expect(cell).toContainText(label)
  }
})

test('an empty state has a heading, a sentence and an action', async ({
  page,
}) => {
  await open(page)
  await expect(
    page.getByRole('heading', { name: 'Ingen saker ennå' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Opprett sak' })).toBeVisible()
})

for (const scheme of ['light', 'dark'] as const) {
  test(`axe finds nothing while a section is editing, in a conflict, device ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page)
    await choose(page, 'conflict')
    const box = section(page)
    await box.getByRole('button', { name: 'Rediger' }).click()
    await box.getByLabel('Navn på skolen').fill('Min versjon')
    await box.getByRole('button', { name: 'Lagre' }).click()
    await box.getByRole('button', { name: 'Se endringene' }).click()
    await expect(box.getByRole('alert')).toContainText('Noen andre har endret')
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
  })
}
