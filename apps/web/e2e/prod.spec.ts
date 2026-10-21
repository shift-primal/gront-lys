import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

// The built app (spec 0005, AC-13): the styleguide is not reachable and not in the bundle.
test('the production build answers 404 on /styleguide', async ({ request }) => {
  const res = await request.get('/styleguide')
  expect(res.status()).toBe(404)
  expect(await res.text()).not.toContain('data-styleguide')
})

test('the production build shows a signed out visit the landing page (spec 0027)', async ({
  request,
}) => {
  const res = await request.get('/')
  expect(res.status()).toBe(200)
  expect(new URL(res.url()).pathname).toBe('/')
  const html = await res.text()
  expect(html).toContain('href="/logg-inn"')
  expect(html).toContain('href="/personvern"')
})

test('the production build serves the social card, the favicon, robots.txt and the sitemap', async ({
  request,
}) => {
  const card = await request.get('/social-card.png')
  expect(card.status()).toBe(200)
  expect(card.headers()['content-type']).toBe('image/png')
  const icon = await request.get('/favicon.svg')
  expect(icon.status()).toBe(200)
  expect((await request.get('/robots.txt')).status()).toBe(200)
  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toContain('<urlset')
})

// A path with a broken percent escape (scanners send these) threw a URIError in h3 before any route
// ran: Nitro logged it as an uncaught exception, Sentry as fatal, and the request never got an answer.
// h3 2.0.1 (Nitro 3.0.260903-beta) answers 400 instead.
test('the production build answers 400 on a malformed path', async ({
  request,
}) => {
  for (const path of ['/%E0%A4%A', '/%', '/api/health%ZZ']) {
    const res = await request.get(path, { timeout: 5_000 })
    expect(res.status(), path).toBe(400)
  }
})

// A CommonJS dep inlined by Vite keeps require('react') as a runtime require, which loads a second React
// (or none in the Docker image) and every page answers 500. Fixed by making apps/web depend on @base-ui/react.
test('the server bundle never requires React at runtime', () => {
  const server = join(import.meta.dirname, '..', '.output', 'server')
  const hits = filesUnder(server).filter(
    (file) =>
      file.endsWith('.mjs') &&
      /__require\(["']react(?:-dom)?(?:\/[^"']*)?["']\)/.test(
        readFileSync(file, 'utf8'),
      ),
  )
  expect(hits).toEqual([])
})

test('the built output holds no styleguide marker', () => {
  const output = join(import.meta.dirname, '..', '.output')
  const hits = filesUnder(output).filter(
    (file) =>
      /\.(?:m?js|css|html|json)$/.test(file) &&
      readFileSync(file, 'utf8').includes('data-styleguide'),
  )
  expect(hits).toEqual([])
})

// The built pages load their scripts and styles differently from vite dev, so the strict policy
// is checked on the built server too (spec 0001, #127).
test('the production build hydrates under the strict Content Security Policy', async ({
  page,
}) => {
  const refused: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) {
      refused.push(message.text())
    }
  })
  const response = await page.goto('/logg-inn')
  expect(response?.headers()['content-security-policy']).toMatch(
    /script-src 'self' 'nonce-[^']+';/,
  )
  await page.waitForFunction(() => !('$_TSR' in window))
  await page.getByRole('link', { name: 'Glemt passordet?' }).click()
  await expect(page).toHaveURL(/\/glemt-passord$/)
  expect(refused).toEqual([])
})
