import { expect, open, takeCspRefusals, test } from './support/fixtures'

// The strict Content Security Policy (spec 0001, #127). The fixtures also fail any test that
// opens a page through them when the policy refuses something on it.

const nonceOf = (policy: string | undefined) =>
  /script-src 'self' 'nonce-([^']+)'/.exec(policy ?? '')?.[1]

test('a page sends the nonce policy, fresh on every request, with no unsafe-inline for scripts', async ({
  request,
}) => {
  const first = await request.get('/logg-inn')
  const second = await request.get('/logg-inn')
  const policy = first.headers()['content-security-policy']
  expect(policy).toBeDefined()
  expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/)
  const nonce = nonceOf(policy)
  expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/)
  expect(nonceOf(second.headers()['content-security-policy'])).not.toBe(nonce)
  expect(policy).toContain(`style-src 'self' 'nonce-${nonce}'`)
})

test('the page hydrates under the policy', async ({ page }) => {
  await open(page, '/logg-inn')
  // `open` waits for TanStack Start to remove its bootstrap object; prove React is attached too.
  const button = page.getByRole('button', { name: 'Logg inn' })
  expect(
    await button.evaluate((el) =>
      Object.keys(el).some((key) => key.startsWith('__reactFiber$')),
    ),
  ).toBe(true)

  // A client side navigation keeps the window, which only a hydrated router can do.
  await page.evaluate(() => {
    ;(window as { stayed?: boolean }).stayed = true
  })
  await page.getByRole('link', { name: 'Glemt passordet?' }).click()
  await expect(page).toHaveURL(/\/glemt-passord$/)
  expect(
    await page.evaluate(() => (window as { stayed?: boolean }).stayed),
  ).toBe(true)
})

test('every inline script on a fresh page carries the nonce from its own header', async ({
  page,
}) => {
  const response = await page.goto('/logg-inn')
  const nonce = nonceOf(response?.headers()['content-security-policy'])
  const scripts = await page.evaluate(() =>
    [...document.querySelectorAll('script')]
      .filter((script) => script.type !== 'application/json')
      .map((script) => script.nonce),
  )
  expect(scripts.length).toBeGreaterThan(0)
  for (const scriptNonce of scripts) expect(scriptNonce).toBe(nonce)
})

test('the browser refuses an inline script without the nonce', async ({
  page,
}) => {
  await open(page, '/logg-inn')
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
