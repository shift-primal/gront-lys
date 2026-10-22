import type { Page } from '@playwright/test'
import { routes, routeUrl } from './routes'
import { expect, open, test } from './support/fixtures'

// Spec 0032, AC-26: the four checks the user named, on every route in routes.ts, on a phone and a
// desktop: (1) the header carries the brand, (2) text in a filled band keeps the gutter from its
// edges, (3) the route line's first and last stops sit on the content edges, (4) a focused control
// keeps its own radius and consecutive fields have room between them.

const viewports = [
  { name: '390px', width: 390, height: 844 },
  { name: '1280px', width: 1280, height: 800 },
] as const

// Every text box inside each filled band, against the band's own edges and the page gutter.
async function bandInsets(page: Page) {
  return page.evaluate(() => {
    const gutter = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--gutter'),
    )
    const px =
      gutter *
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    const found: { left: number; right: number; text: string }[] = []
    for (const band of document.querySelectorAll<HTMLElement>('[data-band]')) {
      const box = band.getBoundingClientRect()
      const walker = document.createTreeWalker(band, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim() ?? ''
        if (!text) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (rect.width === 0) continue
          found.push({
            left: rect.left - box.left - px,
            right: box.right - rect.right - px,
            text,
          })
        }
      }
    }
    return found
  })
}

async function routeEdges(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-route-line]')].map(
      (line) => {
        const content = line.getBoundingClientRect()
        const stops = line.querySelectorAll<HTMLElement>('[data-route-stop]')
        const first = stops[0]?.getBoundingClientRect()
        const last = stops[stops.length - 1]?.getBoundingClientRect()
        return {
          left: (first?.left ?? 0) - content.left,
          right: content.right - (last?.right ?? 0),
        }
      },
    ),
  )
}

// The radius of the first visible input, select and button, before and after focus.
async function radiusOnFocus(page: Page) {
  const out: { selector: string; before: string; after: string }[] = []
  for (const selector of [
    'main input:not([type=hidden]):not([type=checkbox]):not([type=radio])',
    'main select',
    'main button',
  ]) {
    const control = page.locator(selector).filter({ visible: true }).first()
    if ((await control.count()) === 0) continue
    const before = await control.evaluate(
      (el) => getComputedStyle(el).borderRadius,
    )
    await control.focus()
    const after = await control.evaluate(
      (el) => getComputedStyle(el).borderRadius,
    )
    out.push({ selector, before, after })
  }
  return out
}

// The gap between each field and the next one in the same form.
async function fieldGaps(page: Page) {
  return page.evaluate(() => {
    const gaps: number[] = []
    for (const form of document.querySelectorAll('main form')) {
      const fields = [
        ...form.querySelectorAll<HTMLElement>('[data-field]'),
      ].filter((f) => f.offsetParent !== null)
      for (let i = 1; i < fields.length; i++) {
        const above = fields[i - 1]?.getBoundingClientRect()
        const below = fields[i]?.getBoundingClientRect()
        // Fields side by side (a grid row) are not consecutive in the reading order sense here.
        if (above && below && below.top >= above.bottom) {
          gaps.push(below.top - above.bottom)
        }
      }
    }
    return gaps
  })
}

for (const route of routes) {
  for (const viewport of viewports) {
    test(`the four named checks: ${route.path} at ${viewport.name}`, async ({
      browser,
      baseURL,
      leader,
      admin,
      caseFile,
    }) => {
      const context = await browser.newContext({
        baseURL,
        locale: 'nb-NO',
        viewport: { width: viewport.width, height: viewport.height },
        ...('signedIn' in route ? { storageState: leader.storageState } : {}),
        ...('admin' in route ? { storageState: admin.storageState } : {}),
      })
      const page = await context.newPage()
      await open(page, await routeUrl(route, leader, caseFile))

      // (1) The header carries the brand: the mark and the wordmark.
      const header = page.locator('header').first()
      await expect(header.locator('[data-brand-mark]')).toBeVisible()
      await expect(header).toContainText('Grønt Lys')

      // (2) No text in a filled band touches its fill's edge.
      for (const inset of await bandInsets(page)) {
        expect(
          inset.left,
          `"${inset.text}" left of the gutter`,
        ).toBeGreaterThanOrEqual(-1)
        expect(
          inset.right,
          `"${inset.text}" right of the gutter`,
        ).toBeGreaterThanOrEqual(-1)
      }

      // (3) The route line's first and last stops sit on the content's edges.
      for (const edge of await routeEdges(page)) {
        expect(
          Math.abs(edge.left),
          'first stop on the left edge',
        ).toBeLessThanOrEqual(1)
        expect(
          Math.abs(edge.right),
          'last stop on the right edge',
        ).toBeLessThanOrEqual(1)
      }

      // (4) Focus never changes a control's radius, and fields keep 24px between them.
      for (const { selector, before, after } of await radiusOnFocus(page)) {
        expect(after, `${selector} radius on focus`).toBe(before)
      }
      for (const gap of await fieldGaps(page)) {
        expect(gap, 'space between fields').toBeGreaterThanOrEqual(24)
      }
      await context.close()
    })
  }
}
