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

  // Spec 0032, AC-5 and AC-8.
  test('the header carries the brand, the school and role, and the account button; five tabs by role sit below', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const banner = page.getByRole('banner')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText('Grønt Lys')
    await expect(banner).toContainText(leader.schools[0]?.name ?? '')
    await expect(banner).toContainText('Faglig leder')
    await expect(banner.getByRole('button', { name: /Konto$/ })).toBeVisible()
    const tabs = page.getByRole('navigation', { name: 'Snarveier' })
    await expect(tabs).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveText([
      /I dag/,
      'Saker',
      'Meld',
      'Årsplan',
      'Meny',
    ])
    await expect(tabs.getByRole('link', { name: /^I dag/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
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

  test("Meny is a page with the role's groups as rows, Konto and the line about tracking", async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    await page
      .getByRole('navigation', { name: 'Snarveier' })
      .getByRole('link', { name: 'Meny' })
      .click()
    await expect(page).toHaveURL(new RegExp(`${schoolHome(leader)}/meny$`))
    await expect(
      page.getByRole('heading', { level: 1, name: 'Meny' }),
    ).toBeVisible()
    for (const label of ['Plan og folk', 'Skolen', 'Konto']) {
      await expect(
        page.getByRole('heading', { level: 2, name: label }),
      ).toBeVisible()
    }
    const row = await page.getByRole('link', { name: 'Lærere' }).boundingBox()
    expect(row?.height ?? 0).toBeGreaterThanOrEqual(72)
    // I dag and Saker have their own tabs, so Meny does not repeat them.
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Saker' }),
    ).toHaveCount(0)
    await expect(page.getByRole('main')).toContainText(
      'Grønt Lys bruker ingen sporingskapsler',
    )
    await page.getByRole('button', { name: 'Meld fra om et problem' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Meld fra om et problem' }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await axeViolations(page), 'axe on Meny').toEqual([])
  })

  test('Meld rises out of the tab bar and opens "Hva har skjedd?"', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const tabs = page.getByRole('navigation', { name: 'Snarveier' })
    const meld = tabs.getByRole('link', { name: 'Meld' })
    // The round button inside the link rises above the bar's top edge.
    const [meldBox, barBox] = await Promise.all([
      meld.locator('span').first().boundingBox(),
      tabs.boundingBox(),
    ])
    expect(meldBox?.y ?? 0).toBeLessThan(barBox?.y ?? 0)
    await meld.click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hva har skjedd?' }),
    ).toBeVisible()
  })

  test('the controls are at least 44px high', async ({ page, leader }) => {
    await open(page, schoolHome(leader))
    const box = await page.getByRole('button', { name: /Konto$/ }).boundingBox()
    expect(box?.height ?? 0, 'account button').toBeGreaterThanOrEqual(44)
    const tabs = page.getByRole('navigation', { name: 'Snarveier' })
    for (const name of ['Saker', 'Meny']) {
      const tab = await tabs.getByRole('link', { name }).boundingBox()
      expect(tab?.height ?? 0, name).toBeGreaterThanOrEqual(44)
    }
  })
})

test.describe('on a desktop', () => {
  test.use({ viewport: desktop })

  // Spec 0032, AC-6 and AC-7.
  test('the sidebar holds Meld, the groups and Konto; the current item is an outline, never a fill', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const nav = page.getByRole('navigation', { name: 'Hovedmeny' })
    await expect(nav).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(1)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(
      nav.getByRole('link', { name: 'Meld', exact: true }),
    ).toBeVisible()
    for (const label of ['Plan og folk', 'Skolen', 'Konto']) {
      await expect(nav.getByText(label, { exact: true })).toBeVisible()
    }
    const link = nav.getByRole('link', { name: /^I dag/ })
    await expect(link).toHaveAttribute('aria-current', 'page')
    const linkBox = await link.boundingBox()
    expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(40)
    const look = await link.evaluate((el) => {
      const css = getComputedStyle(el)
      return {
        bg: css.backgroundColor,
        border: css.borderTopColor,
        weight: css.fontWeight,
      }
    })
    expect(look.bg).toBe('rgba(0, 0, 0, 0)')
    expect(look.border).not.toBe('rgba(0, 0, 0, 0)')
    expect(Number(look.weight)).toBeGreaterThanOrEqual(700)
    const account = await page
      .getByRole('button', { name: /Konto$/ })
      .boundingBox()
    expect(account?.x ?? 0).toBeGreaterThan(desktop.width / 2)
    expect(account?.y ?? 9999).toBeLessThan(64)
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

  test('Tema in the account menu sets, keeps and clears the choice', async ({
    page,
    leader,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await open(page, schoolHome(leader))
    const html = page.locator('html')
    const trigger = page.getByRole('button', { name: /Konto$/ })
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

  test('the account menu works by keyboard, closes on Escape and returns focus', async ({
    page,
    leader,
  }) => {
    await open(page, schoolHome(leader))
    const trigger = page.getByRole('button', { name: /Konto$/ })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(menu).toContainText('Faglig leder')
    expect(await axeViolations(page), 'axe with the menu open').toEqual([])
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('a click outside closes the account menu', async ({ page, leader }) => {
    await open(page, schoolHome(leader))
    await page.getByRole('button', { name: /Konto$/ }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await page.mouse.click(900, 400)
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
      .getByRole('link', { name: 'Meld', exact: true })
      .click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Siden kunne ikke lastes' }),
    ).toBeVisible()
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    expect(await axeViolations(page), 'axe on the error page').toEqual([])
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Prøv igjen' }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hva har skjedd?' }),
    ).toBeVisible()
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
    const path = `${schoolHome(leader)}/i-dag`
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
    const response = await page.goto(`${schoolHome(leader)}/i-dag`)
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
    // Polled: under load React can attach a moment after the stream's `$_TSR` is gone.
    await expect
      .poll(() =>
        nav
          .getByRole('link', { name: /^I dag/ })
          .first()
          .evaluate((el) =>
            Object.keys(el).some((key) => key.startsWith('__reactFiber$')),
          ),
      )
      .toBe(true)
    await page.evaluate(() => {
      ;(window as { stayed?: boolean }).stayed = true
    })
    await nav.getByRole('link', { name: 'Meld', exact: true }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hva har skjedd?' }),
    ).toBeVisible()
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
