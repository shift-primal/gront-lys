import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// After a deploy, before production is promoted: the build boots, renders in a real browser, and
// reaches its database. Signed out only, so it needs no account (spec 0012).

// Staging sits behind Cloudflare Access; a service token gets through. Its headers go only to
// staging's own origin, never to Sentry or any other host the page calls.
const accessHeaders: Record<string, string> =
  process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET
    ? {
        'CF-Access-Client-Id': process.env.CF_ACCESS_CLIENT_ID,
        'CF-Access-Client-Secret': process.env.CF_ACCESS_CLIENT_SECRET,
      }
    : {}

test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || Object.keys(accessHeaders).length === 0) return
  await page.route(`${new URL(baseURL).origin}/**`, (route) =>
    route.continue({
      headers: { ...route.request().headers(), ...accessHeaders },
    }),
  )
})

test('health answers ok for the deployed commit', async ({ request }) => {
  const res = await request.get('/api/health', { headers: accessHeaders })
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.status).toBe('ok')
  const commit = process.env.SMOKE_COMMIT
  if (commit) expect(body.commit).toBe(commit)
})

test('a signed out visit sees the landing page, and the sign in page, with no errors', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  // The browser asks for /favicon.ico on its own, and the app has none yet.
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    if (msg.location().url.endsWith('/favicon.ico')) return
    errors.push(`${msg.text()} ${msg.location().url}`)
  })
  await page.goto('/')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Logg inn' })
    .first()
    .click()
  await expect(page).toHaveURL(/\/logg-inn$/)
  await expect(page.getByRole('button', { name: 'Logg inn' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(errors).toEqual([])
})

// Better Auth looks the email up, so this answer proves the app reaches its database.
test('an unknown email gets the sign in refusal', async ({ page }) => {
  await page.goto('/logg-inn')
  await page.getByLabel('E-post').fill('smoke-test@example.invalid')
  await page.getByLabel('Passord', { exact: true }).fill('ikke-et-passord-1')
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByRole('alert')).toHaveText('Feil e-post eller passord')
  await expect(page).toHaveURL(/\/logg-inn$/)
})

// The deployed pages carry the strict policy (spec 0001, #127); a refusal on the page shows up
// as a console error in the signed out visit above.
test('a page sends the strict Content Security Policy', async ({ request }) => {
  const res = await request.get('/logg-inn', { headers: accessHeaders })
  const policy = res.headers()['content-security-policy']
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+';/)
  expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/)
})

test('the styleguide is not served', async ({ request }) => {
  const res = await request.get('/styleguide', { headers: accessHeaders })
  expect(res.status()).toBe(404)
})
