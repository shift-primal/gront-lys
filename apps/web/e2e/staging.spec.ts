import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// After a deploy, before production is promoted: the build boots, renders in a real browser, and
// reaches its database. Signed out only, so it needs no account and no secret (spec 0012).

test('health answers ok for the deployed commit', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.status).toBe('ok')
  const commit = process.env.SMOKE_COMMIT
  if (commit) expect(body.commit).toBe(commit)
})

test('a signed out visit lands on the sign in page with no errors', async ({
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
  await expect(page).toHaveURL(/\/logg-inn$/)
  await expect(page.getByRole('button', { name: 'Logg inn' })).toBeVisible()
  const axe = await new AxeBuilder({ page }).analyze()
  expect(axe.violations).toEqual([])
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

test('the styleguide is not served', async ({ request }) => {
  const res = await request.get('/styleguide')
  expect(res.status()).toBe(404)
})
