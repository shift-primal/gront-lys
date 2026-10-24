import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { routes, routeUrl } from './routes'
import { expect, open, test } from './support/fixtures'

const viewports = [
  { name: '390px', width: 390, height: 844 },
  { name: '1280px', width: 1280, height: 800 },
] as const

type Mode = {
  readonly name: string
  readonly device: 'light' | 'dark'
  readonly cookie?: 'light' | 'dark'
}

// With no cookie the device decides; with a cookie the cookie wins over the opposite device setting.
const modes: readonly Mode[] = [
  { name: 'device light, no cookie', device: 'light' },
  { name: 'device dark, no cookie', device: 'dark' },
  { name: 'cookie light', device: 'dark', cookie: 'light' },
  { name: 'cookie dark', device: 'light', cookie: 'dark' },
]

async function expectNoSideways(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow, 'horizontal page scroll').toBeLessThanOrEqual(0)
}

for (const route of routes) {
  for (const viewport of viewports) {
    for (const mode of modes) {
      test(`axe and layout: ${route.path} at ${viewport.name}, ${mode.name}`, async ({
        browser,
        baseURL,
        leader,
        admin,
        caseFile,
      }) => {
        const context = await browser.newContext({
          baseURL,
          locale: 'nb-NO',
          colorScheme: mode.device,
          viewport: { width: viewport.width, height: viewport.height },
          ...('signedIn' in route ? { storageState: leader.storageState } : {}),
          ...('admin' in route ? { storageState: admin.storageState } : {}),
        })
        if (mode.cookie) {
          await context.addCookies([
            { name: 'theme', value: mode.cookie, url: baseURL ?? '' },
          ])
        }
        const page = await context.newPage()

        const foreign: string[] = []
        page.on('request', (request) => {
          const url = new URL(request.url())
          if (url.protocol.startsWith('http') && url.origin !== baseURL) {
            foreign.push(request.url())
          }
        })

        const url = await routeUrl(route, leader, caseFile)
        // Wait for hydration, not only the load event: on the dev server the client still loads
        // its route modules after `goto` resolves, and on a busy run a page that moved on under
        // the reads below failed with "Execution context was destroyed".
        await open(page, url)
        expect(new URL(page.url()).pathname, 'no redirect').toBe(url)
        await page.evaluate(() => document.fonts.ready)

        const theme = mode.cookie ?? mode.device
        const bg = await page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        )
        expect(bg === 'rgb(15, 18, 20)' || bg === 'rgb(244, 247, 245)').toBe(
          true,
        )
        if (theme === 'dark') expect(bg).toBe('rgb(15, 18, 20)')

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(
          results.violations.map((v) => `${v.id}: ${v.help}`),
          'axe violations',
        ).toEqual([])

        await expectNoSideways(page)
        // Its own title, not only the app's name (WCAG 2.4.2), which axe does not check.
        await expect(page).toHaveTitle(/^.+ – Grønt Lys$/)
        expect(foreign, 'requests to another origin').toEqual([])
        await context.close()
      })
    }
  }
}

test('the page has one h1, a header, a main and a skip link first', async ({
  page,
}) => {
  await open(page, '/')
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('header')).toHaveCount(1)
  await expect(page.locator('main')).toHaveCount(1)
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Hopp til innhold' }),
  ).toBeFocused()
})

test('the server renders the chosen theme, so the first paint has no flash', async ({
  playwright,
  baseURL,
}) => {
  // Ask for a page outside a school, signed out.
  const api = await playwright.request.newContext({ baseURL })
  const dark = await api.get('/logg-inn', { headers: { cookie: 'theme=dark' } })
  expect(await dark.text()).toContain('<html lang="nb" data-theme="dark">')
  const light = await api.get('/logg-inn', {
    headers: { cookie: 'theme=light' },
  })
  expect(await light.text()).toContain('<html lang="nb" data-theme="light">')
  const none = await api.get('/logg-inn')
  expect(await none.text()).toContain('<html lang="nb">')
  await api.dispose()
})

test('without JavaScript the page still follows the device setting', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    colorScheme: 'dark',
  })
  const page = await context.newPage()
  await page.goto('/')
  const bg = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  )
  expect(bg).toBe('rgb(15, 18, 20)')
  await context.close()
})

test('Figtree is served from our own origin and covers æ, ø and å (spec 0032, AC-2)', async ({
  page,
  baseURL,
}) => {
  const fonts: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('.woff2')) fonts.push(request.url())
  })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  expect(fonts.length).toBeGreaterThan(0)
  for (const font of fonts) expect(new URL(font).origin).toBe(baseURL)
  const loaded = await page.evaluate(() =>
    document.fonts.check('16px "Figtree Variable"', 'æøåÆØÅ'),
  )
  expect(loaded).toBe(true)
  const family = await page.evaluate(
    () => getComputedStyle(document.body).fontFamily,
  )
  expect(family).toContain('Figtree Variable')
})

test('body text is 16px with line height 1.5', async ({ page }) => {
  // A paragraph of running text on a legal page; the landing page's promises are larger leads.
  await page.goto('/personvern')
  const style = await page.evaluate(() => {
    const p = document.querySelector('main section p')
    if (!p) return undefined
    const css = getComputedStyle(p)
    return { size: css.fontSize, line: css.lineHeight }
  })
  expect(style).toEqual({ size: '16px', line: '24px' })
})
