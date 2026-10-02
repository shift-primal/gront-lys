import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const phone = { width: 390, height: 844 }
const desktop = { width: 1280, height: 800 }

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

// The page is interactive once TanStack Start has hydrated and removed its bootstrap object.
async function open(page: Page, path: string) {
  await page.goto(path)
  await page.waitForFunction(() => !('$_TSR' in window))
}

async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(wcag).analyze()
  return results.violations.map((v) => `${v.id}: ${v.help}`)
}

test.describe('on a phone', () => {
  test.use({ viewport: phone })

  test('the top bar has the name, the theme menu and a menu button; the nav waits in a drawer', async ({
    page,
  }) => {
    await open(page, '/')
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Åpne menyen' }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Utseende' })).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(page.getByRole('main')).toHaveCount(1)
  })

  test('the drawer opens by keyboard, traps focus, and Escape closes it and returns focus', async ({
    page,
  }) => {
    await open(page, '/')
    const opener = page.getByRole('button', { name: 'Åpne menyen' })
    await opener.focus()
    await page.keyboard.press('Enter')
    const drawer = page.getByRole('dialog', { name: 'Meny' })
    await expect(drawer).toBeVisible()
    await expect(
      drawer.getByRole('navigation', { name: 'Hovedmeny' }),
    ).toBeVisible()
    expect(await axeViolations(page), 'axe with the drawer open').toEqual([])
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      // A focus guard may hold focus for a moment before it sends focus back in.
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              Boolean(document.activeElement?.closest('[role="dialog"]')),
            ),
          { message: 'focus stays in the drawer' },
        )
        .toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('a click outside closes the drawer and returns focus to the menu button', async ({
    page,
  }) => {
    await open(page, '/')
    const opener = page.getByRole('button', { name: 'Åpne menyen' })
    await opener.click()
    const drawer = page.getByRole('dialog', { name: 'Meny' })
    await expect(drawer).toBeVisible()
    await page.mouse.click(phone.width - 10, phone.height / 2)
    await expect(drawer).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('a link to another page closes the drawer and focus goes to main', async ({
    page,
  }) => {
    await open(page, '/styleguide')
    await page.getByRole('button', { name: 'Åpne menyen' }).click()
    await page
      .getByRole('dialog', { name: 'Meny' })
      .getByRole('link', { name: 'Oversikt' })
      .click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('the controls are at least 44px high', async ({ page }) => {
    await open(page, '/')
    for (const name of ['Åpne menyen', 'Utseende']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44)
    }
  })
})

test.describe('on a desktop', () => {
  test.use({ viewport: desktop })

  test('the sidebar holds the brand, the navigation and the theme menu at the bottom', async ({
    page,
  }) => {
    await open(page, '/')
    const nav = page.getByRole('navigation', { name: 'Hovedmeny' })
    await expect(nav).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(1)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Åpne menyen' })).toBeHidden()
    const link = nav.getByRole('link', { name: 'Oversikt' })
    await expect(link).toHaveAttribute('aria-current', 'page')
    const theme = await page
      .getByRole('button', { name: 'Utseende' })
      .boundingBox()
    const navBox = await nav.boundingBox()
    expect((theme?.y ?? 0) > (navBox?.y ?? 0)).toBe(true)
    expect(theme?.x ?? 9999).toBeLessThan(256)
  })

  test('the skip link is first and moves focus to main', async ({ page }) => {
    await open(page, '/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Hopp til innhold' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('focus does not move to main on first load', async ({ page }) => {
    await open(page, '/')
    const active = await page.evaluate(() => document.activeElement?.tagName)
    expect(active).toBe('BODY')
  })

  test('the theme menu sets, keeps and clears the choice', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await open(page, '/')
    const html = page.locator('html')
    const trigger = page.getByRole('button', { name: 'Utseende' })
    await expect(html).not.toHaveAttribute('data-theme', /.*/)

    await trigger.click()
    await page.getByRole('menuitemradio', { name: 'Mørk' }).click()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    let cookies = await page.context().cookies()
    expect(cookies.find((c) => c.name === 'theme')).toMatchObject({
      value: 'dark',
      path: '/',
      sameSite: 'Lax',
    })

    await page.reload()
    await page.waitForFunction(() => !('$_TSR' in window))
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await trigger.click()
    await expect(
      page.getByRole('menuitemradio', { name: 'Mørk' }),
    ).toBeChecked()

    await page.getByRole('menuitemradio', { name: 'System' }).click()
    await expect(html).not.toHaveAttribute('data-theme', /.*/)
    cookies = await page.context().cookies()
    expect(cookies.find((c) => c.name === 'theme')).toBeUndefined()
  })

  test('the theme menu works by keyboard, closes on Escape and returns focus', async ({
    page,
  }) => {
    await open(page, '/')
    const trigger = page.getByRole('button', { name: 'Utseende' })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    expect(await axeViolations(page), 'axe with the menu open').toEqual([])
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('a click outside closes the theme menu', async ({ page }) => {
    await open(page, '/')
    await page.getByRole('button', { name: 'Utseende' }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await page.mouse.click(900, 300)
    await expect(menu).toBeHidden()
  })
})
