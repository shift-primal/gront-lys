import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  expect,
  schoolHome,
  takeCspRefusals,
  schoolTest as test,
} from './support/fixtures'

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

  test('the top bar has the page title and the theme menu; a tab bar holds the first items and Meny', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const banner = page.getByRole('banner')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText('Innboks')
    await expect(page.getByRole('button', { name: 'Utseende' })).toBeVisible()
    const tabs = page.getByRole('navigation', { name: 'Snarveier' })
    await expect(tabs).toBeVisible()
    await expect(tabs.getByRole('link', { name: 'Innboks' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(
      tabs.getByRole('button', { name: 'Meny', exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Hovedmeny' }),
    ).toHaveCount(0)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(page.getByRole('main')).toHaveCount(1)
  })

  test('the tab bar never covers the end of the page', async ({ page }) => {
    await open(page, '/styleguide')
    // The styleguide loads lazily; scroll once all of it is there.
    await expect(page.getByRole('heading', { name: 'Stilguide' })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const [mainBottom, tabsTop] = await page.evaluate(() => [
      document.querySelector('main')?.getBoundingClientRect().bottom ?? 0,
      document
        .querySelector('nav[aria-label="Snarveier"]')
        ?.getBoundingClientRect().top ?? 0,
    ])
    expect(mainBottom).toBeLessThanOrEqual(tabsTop + 1)
  })

  test('Meny opens the whole menu as a sheet by keyboard; it traps focus, and Escape closes it and returns focus', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const opener = page.getByRole('button', { name: 'Meny', exact: true })
    await opener.focus()
    await page.keyboard.press('Enter')
    const sheet = page.getByRole('dialog', { name: 'Meny', exact: true })
    await expect(sheet).toBeVisible()
    await expect(
      sheet.getByRole('navigation', { name: 'Hovedmeny' }),
    ).toBeVisible()
    await expect(sheet).toContainText('Grønt Lys bruker ingen sporingskapsler')
    const row = await sheet.getByRole('link', { name: 'Innboks' }).boundingBox()
    expect(row?.height ?? 0).toBeGreaterThanOrEqual(48)
    expect(await axeViolations(page), 'axe with the sheet open').toEqual([])
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      // A focus guard may hold focus for a moment before it sends focus back in.
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              Boolean(document.activeElement?.closest('[role="dialog"]')),
            ),
          { message: 'focus stays in the sheet' },
        )
        .toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('a click outside closes the sheet and returns focus to Meny', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const opener = page.getByRole('button', { name: 'Meny', exact: true })
    await opener.click()
    const sheet = page.getByRole('dialog', { name: 'Meny', exact: true })
    await expect(sheet).toBeVisible()
    await page.mouse.click(phone.width / 2, 20)
    await expect(sheet).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('the current page link closes the sheet and returns focus to Meny', async ({
    page,
    leader,
  }) => {
    // The school opens on Innboks (spec 0007, AC-8); a link to another page sends focus to
    // main instead (handleNavigate in app-shell.tsx).
    await open(page, schoolHome(leader))
    const opener = page.getByRole('button', { name: 'Meny', exact: true })
    await opener.click()
    await page
      .getByRole('dialog', { name: 'Meny', exact: true })
      .getByRole('link', { name: 'Innboks' })
      .click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`${schoolHome(leader)}/innboks$`))
    await expect(opener).toBeFocused()
  })

  test('the controls are at least 44px high', async ({ page, leader }) => {
    await open(page, schoolHome(leader))
    for (const name of ['Meny', 'Utseende']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44)
    }
  })
})

test.describe('on a desktop', () => {
  test.use({ viewport: desktop })

  test('the sidebar holds the brand and the navigation; the top bar holds the theme menu on the right', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const nav = page.getByRole('navigation', { name: 'Hovedmeny' })
    await expect(nav).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(1)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(
      page.getByRole('button', { name: 'Meny', exact: true }),
    ).toBeHidden()
    const link = nav.getByRole('link', { name: 'Innboks' })
    await expect(link).toHaveAttribute('aria-current', 'page')
    const linkBox = await link.boundingBox()
    expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(40)
    const theme = await page
      .getByRole('button', { name: 'Utseende' })
      .boundingBox()
    expect(theme?.x ?? 0).toBeGreaterThan(desktop.width / 2)
    expect(theme?.y ?? 9999).toBeLessThan(56)
  })

  test('the sidebar collapses to icons, keeps the names, shows a tooltip on focus, and remembers the choice', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    await page.getByRole('button', { name: 'Skjul menyen' }).click()
    const nav = page.getByRole('navigation', { name: 'Hovedmeny' })
    const navBox = await nav.boundingBox()
    expect(navBox?.width ?? 999).toBeLessThan(72)
    const link = nav.getByRole('link', { name: 'Innboks' })
    await expect(link).toBeVisible()
    // Tab from the skip link, so the focus is keyboard focus.
    await page.getByRole('link', { name: 'Hopp til innhold' }).focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await expect(
      page.locator('[aria-hidden="true"]', { hasText: /^Innboks$/ }),
    ).toBeVisible()
    expect(await axeViolations(page), 'axe with the sidebar collapsed').toEqual(
      [],
    )

    await page.reload()
    await page.waitForFunction(() => !('$_TSR' in window))
    const expand = page.getByRole('button', { name: 'Vis hele menyen' })
    await expect(expand).toBeVisible()
    await expand.click()
    await expect(
      page.getByRole('button', { name: 'Skjul menyen' }),
    ).toBeVisible()
  })

  test('the skip link is first and moves focus to main', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Hopp til innhold' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('focus does not move to main on first load', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const active = await page.evaluate(() => document.activeElement?.tagName)
    expect(active).toBe('BODY')
  })

  test('the theme menu sets, keeps and clears the choice', async ({
    page,
    leader,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await open(page, schoolHome(leader))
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
    leader,
  }) => {
    await open(page, schoolHome(leader))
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

  test('a click outside closes the theme menu', async ({ page, leader }) => {
    await open(page, schoolHome(leader))
    await page.getByRole('button', { name: 'Utseende' }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await page.mouse.click(900, 300)
    await expect(menu).toBeHidden()
  })

  test('a page that fails to load says so in bokmål and offers a retry that works once back online', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    await page.context().setOffline(true)
    await page
      .getByRole('navigation', { name: 'Hovedmeny' })
      .getByRole('link', { name: 'Meld avvik' })
      .click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Siden kunne ikke lastes' }),
    ).toBeVisible()
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    expect(await axeViolations(page), 'axe on the error page').toEqual([])
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Prøv igjen' }).click()
    await expect(page.getByLabel('Kort tittel')).toBeVisible()
  })
})

// The strict Content Security Policy (spec 0001, #127). The fixtures also fail every test whose
// pages the policy refuses anything on.
test.describe('under the strict Content Security Policy', () => {
  const nonceOf = (policy: string | undefined) =>
    /script-src 'self' 'nonce-([^']+)'/.exec(policy ?? '')?.[1]

  test('a page sends the nonce policy, fresh on every request, with no unsafe-inline for scripts', async ({
    request,
    leader,
  }) => {
    const path = `${schoolHome(leader)}/innboks`
    const first = await request.get(path)
    const second = await request.get(path)
    const policy = first.headers()['content-security-policy']
    expect(policy).toBeDefined()
    expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/)
    const nonce = nonceOf(policy)
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/)
    expect(nonceOf(second.headers()['content-security-policy'])).not.toBe(nonce)
    expect(policy).toContain(`style-src 'self' 'nonce-${nonce}'`)
  })

  test('every inline script carries the nonce from its own response', async ({
    page,
    leader,
  }) => {
    const response = await page.goto(`${schoolHome(leader)}/innboks`)
    const nonce = nonceOf(response?.headers()['content-security-policy'])
    const scripts = await page.evaluate(() =>
      [...document.querySelectorAll('script')]
        .filter((script) => script.type !== 'application/json')
        .map((script) => script.nonce),
    )
    expect(scripts.length).toBeGreaterThan(0)
    for (const scriptNonce of scripts) expect(scriptNonce).toBe(nonce)
  })

  test('the page hydrates: React is attached and a link navigates without a reload', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const nav = page.getByRole('navigation', { name: 'Hovedmeny' })
    expect(
      await nav
        .getByRole('link', { name: 'Innboks' })
        .first()
        .evaluate((el) =>
          Object.keys(el).some((key) => key.startsWith('__reactFiber$')),
        ),
    ).toBe(true)
    await page.evaluate(() => {
      ;(window as { stayed?: boolean }).stayed = true
    })
    await nav.getByRole('link', { name: 'Meld avvik' }).first().click()
    await expect(page.getByLabel('Kort tittel')).toBeVisible()
    expect(
      await page.evaluate(() => (window as { stayed?: boolean }).stayed),
    ).toBe(true)
  })

  test('the browser refuses an inline script without the nonce', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const ran = await page.evaluate(async () => {
      const script = document.createElement('script')
      script.textContent = 'window.injected = true'
      document.body.append(script)
      await new Promise((resolve) => setTimeout(resolve, 50))
      return (window as { injected?: boolean }).injected === true
    })
    expect(ran).toBe(false)
    // The refusal is the point here, so it is taken off the list every test is checked against.
    await expect.poll(() => takeCspRefusals().length).toBeGreaterThan(0)
  })

  test('a response that is not a page gets the policy without a nonce', async ({
    request,
  }) => {
    const policy = (await request.get('/api/health')).headers()[
      'content-security-policy'
    ]
    expect(policy).toContain("script-src 'self';")
    expect(policy).not.toContain('nonce-')
  })
})
