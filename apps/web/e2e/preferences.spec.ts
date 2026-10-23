import type { Browser, Page } from '@playwright/test'
import { type AppRoute, routes, routeUrl } from './routes'
import { type CaseFile, expect, type Leader, test } from './support/fixtures'

async function open(page: Page, route: string) {
  await page.goto(route)
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

// WCAG 1.4.12 text spacing values.
const textSpacing = `
  * {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p { margin-bottom: 2em !important; }
`

// Through the CSSOM, as a reader's extension would: the strict Content Security Policy refuses
// an inline style tag without the page's nonce (spec 0001).
async function addTextSpacing(page: Page) {
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }, textSpacing)
}

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

// A signed in route opens as the worker's faglig leder.
async function routePage(
  browser: Browser,
  baseURL: string | undefined,
  leader: Leader,
  caseFile: () => Promise<CaseFile>,
  route: AppRoute,
  viewport: { width: number; height: number },
) {
  const context = await browser.newContext({
    baseURL,
    locale: 'nb-NO',
    viewport,
    ...('signedIn' in route ? { storageState: leader.storageState } : {}),
  })
  const page = await context.newPage()
  await open(page, await routeUrl(route, leader, caseFile))
  return { context, page }
}

for (const route of routes) {
  for (const width of [320, 390]) {
    test(`${route.path} has no sideways scroll at ${width}px, also with text spacing`, async ({
      browser,
      baseURL,
      leader,
      caseFile,
    }) => {
      const { context, page } = await routePage(
        browser,
        baseURL,
        leader,
        caseFile,
        route,
        {
          width,
          height: 800,
        },
      )
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      await addTextSpacing(page)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      await context.close()
    })
  }

  test(`${route.path} survives 200 percent zoom`, async ({
    browser,
    baseURL,
    leader,
    caseFile,
  }) => {
    // 200 percent zoom of a 1280px window is a 640px wide viewport.
    const { context, page } = await routePage(
      browser,
      baseURL,
      leader,
      caseFile,
      route,
      {
        width: 640,
        height: 400,
      },
    )
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    await context.close()
  })
}

test('controls are 44px high below 768px and 36px from 768px', async ({
  page,
}) => {
  const heights = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'main button, main input:not([type="checkbox"]):not([type="radio"]), main select',
        ),
      ]
        .filter((el) => el.getBoundingClientRect().height > 0)
        .map((el) => Math.round(el.getBoundingClientRect().height)),
    )
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/styleguide')
  expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(44)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, '/styleguide')
  expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(36)
})

// A list row is no button to the eye: the hairlines between rows bound it (spec 0032, AC-11). A
// fold's toggle reads as a heading with its chevron, like a `summary`, so it has none either.
test('forced colors keep the focus outline, and buttons and inputs keep a border', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page, '/styleguide')
  const secondary = page.getByRole('button', { name: 'Avbryt' }).first()
  await secondary.focus()
  const outline = await secondary.evaluate((el) => {
    const css = getComputedStyle(el)
    return { style: css.outlineStyle, width: css.outlineWidth }
  })
  expect(outline.style).not.toBe('none')
  expect(Number.parseFloat(outline.width)).toBeGreaterThanOrEqual(2)

  const borders = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'main button:not([disabled]):not([role="tab"]):not([data-list-row]):not([data-fold-toggle]), main input[type="text"], main input[type="email"], main textarea, main select',
      ),
    ].map((el) => {
      const css = getComputedStyle(el)
      return Number.parseFloat(css.borderTopWidth) > 0
    }),
  )
  expect(borders.length).toBeGreaterThan(3)
  expect(borders.every(Boolean)).toBe(true)
})

test('every animation is off under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/styleguide')
  const slow = await page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>('main *')].filter((el) =>
        // A fold's body is the ::details-content pseudo element, which `main *` does not reach.
        [undefined, '::details-content'].some((pseudo) => {
          const css = getComputedStyle(el, pseudo)
          return (
            Number.parseFloat(css.animationDuration) > 0.001 ||
            Number.parseFloat(css.transitionDuration) > 0.001
          )
        }),
      ).length,
  )
  expect(slow).toBe(0)
})
