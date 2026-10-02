import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function open(page: Page) {
  await page.goto('/styleguide')
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
}

// Overlays fade in over 150ms; wait for that so focus and contrast are read from the settled state.
// Endless animations (the Skeleton pulse on the styleguide) never finish, so they are not waited for.
async function settled(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  )
}

// A click on the backdrop, away from the panel, is a click outside.
async function clickOutside(page: Page) {
  await page.mouse.click(2, 2)
}

test('a dialog closes with Escape and gives focus back to its button', async ({
  page,
}) => {
  await open(page)
  const opener = page.getByRole('button', { name: 'Åpne dialog', exact: true })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Slette utkastet?' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test('a dialog closes on a click outside', async ({ page }) => {
  await open(page)
  const opener = page.getByRole('button', { name: 'Åpne dialog', exact: true })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Slette utkastet?' })
  await expect(dialog).toBeVisible()
  await clickOutside(page)
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test('a dialog traps focus while it is open', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Åpne dialog', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Slette utkastet?' })
  await expect(dialog).toBeVisible()
  await settled(page)
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    // Past the last control, focus rests on an edge guard for a frame before it wraps to the first control,
    // so read it with a retry instead of right after the key press.
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true)
  }
})

test('a dialog with unsaved input ignores a click outside but still closes with Escape', async ({
  page,
}) => {
  await open(page)
  const opener = page.getByRole('button', {
    name: 'Åpne dialog med ulagret tekst',
  })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Ny merknad' })
  await dialog.getByLabel('Merknad').fill('Halvferdig tekst')
  await clickOutside(page)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Merknad')).toHaveValue('Halvferdig tekst')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test('a drawer closes with Escape and on a click outside, and focus goes back', async ({
  page,
}) => {
  await open(page)
  const opener = page.getByRole('button', { name: 'Åpne skuff' })
  await opener.click()
  const drawer = page.getByRole('dialog', { name: 'Filter' })
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(opener).toBeFocused()

  await opener.click()
  await expect(drawer).toBeVisible()
  await page.mouse.click(2, 400)
  await expect(drawer).toBeHidden()
  await expect(opener).toBeFocused()
})

test('a menu moves with the arrows, closes with Escape and on a click outside', async ({
  page,
}) => {
  await open(page)
  const trigger = page.getByRole('button', { name: 'Handlinger' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem').nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await expect(menu).toBeVisible()
  await clickOutside(page)
  await expect(menu).toBeHidden()
})

test('tabs move with the arrows, Enter chooses one and shows its panel', async ({
  page,
}) => {
  await open(page)
  const list = page.getByRole('tablist', { name: 'Visning' })
  const first = list.getByRole('tab', { name: 'Oversikt' })
  await first.focus()
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Her står oversikten.')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(list.getByRole('tab', { name: 'Frister' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(list.getByRole('tab', { name: 'Frister' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByText('Her står fristene.')).toBeVisible()
})

test('inline status uses status for success and alert for errors, with an icon and words', async ({
  page,
}) => {
  await open(page)
  const ok = page
    .getByRole('status')
    .filter({ hasText: 'Endringene er lagret' })
  await expect(ok.locator('svg[aria-hidden="true"]')).toHaveCount(1)
  const danger = page
    .getByRole('alert')
    .filter({ hasText: 'Kunne ikke lagre. Prøv igjen.' })
  await expect(danger.locator('svg[aria-hidden="true"]')).toHaveCount(1)
})

test.describe('a toast', () => {
  async function show(page: Page) {
    await page.clock.install()
    await open(page)
    await page.getByRole('button', { name: 'Vis melding' }).click()
    const region = page.getByRole('region', { name: 'Meldinger' })
    await expect(region).toContainText('Utkast lagret automatisk')
    return region
  }

  test('stays for at least 8 seconds, then goes away', async ({ page }) => {
    const region = await show(page)
    await page.clock.runFor(7000)
    await expect(region).toContainText('Utkast lagret automatisk')
    await page.clock.runFor(2500)
    await expect(region).not.toContainText('Utkast lagret automatisk')
  })

  test('waits while the pointer is over it', async ({ page }) => {
    const region = await show(page)
    await region.getByText('Utkast lagret automatisk').hover()
    await page.clock.runFor(20_000)
    await expect(region).toContainText('Utkast lagret automatisk')
  })

  test('is reached with F6 and dismissed from the keyboard', async ({
    page,
  }) => {
    const region = await show(page)
    await page.keyboard.press('F6')
    const close = region.getByRole('button', { name: 'Lukk' })
    for (let i = 0; i < 4; i++) {
      if (await close.evaluate((el) => el === document.activeElement)) break
      await page.keyboard.press('Tab')
    }
    await expect(close).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(region).not.toContainText('Utkast lagret automatisk')
  })

  test('is announced politely', async ({ page }) => {
    const region = await show(page)
    await expect(region).toHaveAttribute('aria-live', 'polite')
  })
})

test('overlays stop animating under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await page.getByRole('button', { name: 'Åpne dialog', exact: true }).click()
  const popup = page.getByRole('dialog', { name: 'Slette utkastet?' })
  const duration = await popup.evaluate(
    (el) => getComputedStyle(el).transitionDuration,
  )
  expect(Number.parseFloat(duration)).toBeLessThan(0.001)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`axe finds nothing with a dialog, a menu and a toast open, device ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page)
    await page.getByRole('button', { name: 'Vis melding' }).click()
    await expect(page.getByRole('region', { name: 'Meldinger' })).toContainText(
      'Utkast lagret automatisk',
    )
    await page.getByRole('button', { name: 'Åpne dialog', exact: true }).click()
    await expect(
      page.getByRole('dialog', { name: 'Slette utkastet?' }),
    ).toBeVisible()
    await settled(page)
    const dialogResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(dialogResults.violations).toEqual([])
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Handlinger' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await settled(page)
    const menuResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(menuResults.violations).toEqual([])
  })
}
