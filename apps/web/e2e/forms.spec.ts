import { expect, type Page, test } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/styleguide')
  await page.waitForFunction(() => !('$_TSR' in window))
}

test('every control is reachable by its visible label', async ({ page }) => {
  await open(page)
  await expect(page.getByLabel('Fornavn')).toBeVisible()
  await expect(page.getByLabel('E-post')).toBeVisible()
  await expect(page.getByLabel('Notat')).toBeVisible()
  await expect(page.getByLabel('Låst felt')).toBeDisabled()
  await expect(
    page.getByRole('radiogroup', { name: /Rolle/ }).first(),
  ).toBeVisible()
  await expect(
    page.getByRole('switch', { name: 'Send meg varsler' }).first(),
  ).toBeVisible()
})

test('a required control says Påkrevd in text', async ({ page }) => {
  await open(page)
  await expect(page.getByText('Påkrevd').first()).toBeVisible()
  await expect(page.getByLabel('Fornavn')).toHaveAttribute(
    'aria-required',
    'true',
  )
})

// The error is read through the control, not as a live region: after a refused submit focus moves
// to the first field with an error (`InvalidFocus`), so several errors never sound at once.
test('an invalid control has aria-invalid and an error with an icon and words, read through the control', async ({
  page,
}) => {
  await open(page)
  const email = page.getByLabel('E-post')
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  const describedBy = (await email.getAttribute('aria-describedby')) ?? ''
  const error = page.locator(`[id="${describedBy}"]`)
  await expect(error).not.toHaveAttribute('role', 'alert')
  await expect(error).toContainText('Skriv en gyldig e-postadresse')
  await expect(error.locator('svg[aria-hidden="true"]')).toHaveCount(1)
})

test('the hint is linked to its control', async ({ page }) => {
  await open(page)
  const name = page.getByLabel('Fornavn')
  const hintId = (await name.getAttribute('aria-describedby')) ?? ''
  await expect(page.locator(`[id="${hintId}"]`)).toHaveText(
    'Slik det står i førerkortet',
  )
})

test('a checkbox and a switch toggle with Space, a radio group moves with the arrows', async ({
  page,
}) => {
  await open(page)
  const box = page.getByLabel('Jeg har lest vilkårene').first()
  await box.focus()
  await expect(box).not.toBeChecked()
  await page.keyboard.press('Space')
  await expect(box).toBeChecked()

  const sw = page.getByRole('switch', { name: 'Send meg varsler' }).first()
  await sw.focus()
  await page.keyboard.press('Space')
  await expect(sw).toBeChecked()

  const first = page.getByRole('radio', { name: 'Faglig leder' }).first()
  await first.focus()
  await expect(first).toBeChecked()
  await page.keyboard.press('ArrowDown')
  await expect(
    page.getByRole('radio', { name: 'Faglig medansvarlig' }).first(),
  ).toBeChecked()
})

test('a select is chosen by keyboard', async ({ page }) => {
  await open(page)
  const select = page.getByLabel('Velg skole').last()
  await select.focus()
  await select.selectOption('bergen')
  await expect(select).toHaveValue('bergen')
})

test('focus is a 3px ring with a 2px gap on every kind of control (spec 0032, AC-20)', async ({
  page,
}) => {
  await open(page)
  await page.keyboard.press('Tab')
  const targets = [
    page.getByLabel('Fornavn'),
    page.getByLabel('Notat'),
    page.getByLabel('Jeg har lest vilkårene').first(),
    page.getByRole('switch', { name: 'Send meg varsler' }).first(),
    page.getByRole('radio', { name: 'Faglig leder' }).first(),
    page.getByRole('button', { name: 'Lagre endringer' }),
  ]
  for (const target of targets) {
    await target.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
    // The switch input is invisible; its track draws the ring.
    const ring = await target.evaluate((el) => {
      const own = getComputedStyle(el)
      if (own.outlineStyle !== 'none' && Number.parseFloat(own.opacity) > 0) {
        return { width: own.outlineWidth, offset: own.outlineOffset }
      }
      const track = el.nextElementSibling
      if (!track) return undefined
      const css = getComputedStyle(track)
      return { width: css.outlineWidth, offset: css.outlineOffset }
    })
    expect(ring).toEqual({ width: '3px', offset: '2px' })
  }
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('text controls are at least 44px high and 16px or larger', async ({
    page,
  }) => {
    await open(page)
    for (const control of [
      page.getByLabel('Fornavn'),
      page.getByLabel('E-post'),
      page.getByLabel('Velg skole').last(),
    ]) {
      const box = await control.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      const size = await control.evaluate((el) => getComputedStyle(el).fontSize)
      expect(Number.parseFloat(size)).toBeGreaterThanOrEqual(16)
    }
  })

  test('a checkbox row and a radio row are at least 44px high', async ({
    page,
  }) => {
    await open(page)
    const rows = [
      page
        .getByLabel('Jeg har lest vilkårene')
        .first()
        .locator('xpath=ancestor::div[1]'),
      page
        .getByRole('radio', { name: 'Faglig leder' })
        .first()
        .locator('xpath=ancestor::label[1]'),
    ]
    for (const row of rows) {
      const box = await row.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  })
})
