import {
  expect,
  freshIp,
  open,
  signedInContext,
  signInWithForm,
  test,
} from './support/fixtures'
import { emailTo } from './support/outbox'

// Spec 0006's critical scenarios against the real app. Throttle counting, the events and the
// cleanup are proven against the database in the integration tests.

// A real Chrome on Windows, so the session list has a browser to name (Playwright's own agent
// says HeadlessChrome, which no person uses).
const chromeOnWindows =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'

test.use({ userAgent: chromeOnWindows })

test('happy path: sign in, land in the school, see this session on Konto, sign out (AC-1, AC-6, AC-10, AC-13)', async ({
  page,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })

  await open(page, '/logg-inn')
  await signInWithForm(page, account)
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/i-dag$`))
  await expect(page.getByRole('banner')).toBeVisible()
  await expect(
    page.getByRole('banner').getByText(school.name).filter({ visible: true }),
  ).toBeVisible()

  const cookie = (await page.context().cookies()).find(
    (c) => c.name === 'better-auth.session_token',
  )
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' })

  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Konto' }).click()
  await expect(page).toHaveURL(/\/konto$/)
  const rows = page.getByRole('list', { name: 'Steder kontoen er logget inn' })
  await expect(rows.getByRole('listitem')).toHaveCount(1)
  await expect(rows).toContainText('Denne økten')
  await expect(rows).toContainText('Chrome på Windows')

  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Logg ut' }).click()
  await expect(page).toHaveURL(/\/logg-inn$/)
  expect(await data.sessionCount(account.userId)).toBe(0)
})

test('a signed out page comes back after sign in, and an unsafe til never leaves the site (AC-5)', async ({
  page,
  data,
}) => {
  // Signs in, then lands on Innboks five times against the remote test database.
  test.slow()
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })

  await open(page, '/konto')
  await expect(page).toHaveURL(/\/logg-inn\?til=%2Fkonto$/)
  await signInWithForm(page, account)
  await expect(page).toHaveURL(/\/konto$/)

  for (const til of [
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    '/logg-inn',
  ]) {
    await open(page, `/logg-inn?til=${encodeURIComponent(til)}`)
    await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/i-dag$`))
  }
})

test('a wrong password and an unknown email give the same message (AC-2)', async ({
  page,
  data,
}) => {
  const account = await data.account()
  await open(page, '/logg-inn')
  await signInWithForm(page, { ...account, password: 'feil-passord-her' })
  await expect(page.getByRole('alert')).toHaveText('Feil e-post eller passord')
  await signInWithForm(page, {
    ...account,
    email: `ingen-${account.email}`,
  })
  await expect(page.getByRole('alert')).toHaveText('Feil e-post eller passord')
  await expect(page).toHaveURL(/\/logg-inn$/)
})

test('the form checks the fields first, and the password can be shown (AC-16)', async ({
  page,
}) => {
  await open(page, '/logg-inn')
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByText('Skriv e-posten din')).toBeVisible()
  await expect(page.getByText('Skriv passordet ditt')).toBeVisible()
  const password = page.getByLabel('Passord', { exact: true })
  await password.fill('hemmelig')
  await expect(password).toHaveAttribute('type', 'password')
  const toggle = page.getByRole('button', { name: 'Vis passord' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(password).toHaveAttribute('type', 'text')
})

test('reset: the link from the outbox sets a new password, ends the old session, and leaves the address bar (AC-7, AC-8, AC-15)', async ({
  browser,
  baseURL,
  page,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const before = await signedInContext(browser, baseURL ?? '', account)

  await open(page, '/glemt-passord')
  await page.getByLabel('E-post').fill(account.email)
  await page.getByRole('button', { name: 'Send lenke' }).click()
  await expect(page.getByRole('status')).toContainText(
    'Hvis e-posten finnes hos oss, har vi sendt en lenke',
  )

  await expect
    .poll(() => emailTo(account.email), { timeout: 15_000 })
    .toBeTruthy()
  const mail = await emailTo(account.email)
  const link = mail?.text.match(
    /https?:\/\/\S+tilbakestill-passord\?token=\S+/,
  )?.[0]
  expect(link).toBeTruthy()

  await open(page, new URL(link ?? '').pathname + new URL(link ?? '').search)
  await expect(page).toHaveURL(/\/tilbakestill-passord$/)
  const newPassword = `nytt-e2e-passord-${Date.now()}`
  await page.getByLabel('Nytt passord', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Lagre passordet' }).click()
  await expect(page).toHaveURL(/\/logg-inn\?melding=passord-endret$/)
  await expect(page.getByRole('status')).toContainText('Passordet er endret')

  await before.page.goto('/konto')
  await expect(before.page).toHaveURL(/\/logg-inn/)
  await before.context.close()

  await signInWithForm(page, { ...account, password: newPassword })
  await expect(page).toHaveURL(new RegExp(`/s/${school.slug}/i-dag$`))

  // The token works once.
  await open(page, new URL(link ?? '').pathname + new URL(link ?? '').search)
  await page
    .getByLabel('Nytt passord', { exact: true })
    .fill(`${newPassword}-igjen`)
  await page.getByRole('button', { name: 'Lagre passordet' }).click()
  await expect(
    page.getByRole('heading', { name: 'Lenken er utløpt eller brukt' }),
  ).toBeVisible()
})

test('the reset page is served with Referrer-Policy: no-referrer, so the token never leaks in a referrer (AC-8)', async ({
  request,
}) => {
  const response = await request.get('/tilbakestill-passord?token=finnes-ikke')
  expect(response.headers()['referrer-policy']).toBe('no-referrer')
  // Nor in a cache, here or for an email change link (issue 164).
  expect(response.headers()['cache-control']).toBe('no-store')
  const confirm = await request.get('/bekreft-epost?token=finnes-ikke')
  expect(confirm.headers()['cache-control']).toBe('no-store')
  // The app wide headers arrive too, without replacing the route's stricter referrer rule.
  expect(response.headers()['content-security-policy']).toContain(
    "frame-ancestors 'none'",
  )
  expect(response.headers()['x-content-type-options']).toBe('nosniff')
})

test('ending another session from Konto signs that browser out on its next request (AC-4, AC-10)', async ({
  browser,
  baseURL,
  data,
}) => {
  const school = await data.school()
  const account = await data.account()
  await data.member({ schoolId: school.id, userId: account.userId })
  const mine = await signedInContext(browser, baseURL ?? '', account)
  const other = await signedInContext(browser, baseURL ?? '', account)
  const third = await signedInContext(browser, baseURL ?? '', account)

  await open(mine.page, '/konto')
  const table = mine.page.getByRole('list', {
    name: 'Steder kontoen er logget inn',
  })
  await expect(table.getByRole('listitem')).toHaveCount(3)
  await table
    .getByRole('button', { name: /^Logg ut økten i/ })
    .first()
    .click()
  await expect(
    mine.page.getByRole('status').filter({ hasText: 'Økten er logget ut.' }),
  ).toBeVisible()
  await expect(table.getByRole('listitem')).toHaveCount(2)

  await mine.page
    .getByRole('button', { name: 'Logg ut av alle andre økter' })
    .click()
  const dialog = mine.page.getByRole('dialog', {
    name: 'Logge ut av alle andre økter?',
  })
  await dialog.getByRole('button', { name: 'Logg ut alle andre' }).click()
  await expect(
    mine.page.getByRole('status').filter({ hasText: 'Økten er logget ut.' }),
  ).toBeVisible()
  await expect(table.getByRole('listitem')).toHaveCount(1)
  await expect(
    mine.page.getByText('Kontoen er bare logget inn her.'),
  ).toBeVisible()

  for (const gone of [other, third]) {
    await gone.page.goto(`/s/${school.slug}`)
    await expect(gone.page).toHaveURL(/\/logg-inn\?til=/)
    await gone.context.close()
  }
  expect(await data.sessionCount(account.userId)).toBe(1)
  await mine.context.close()
})

test('two schools land on the picker, none on Ingen skole (the picker too), a paused school says so, a closed one is read only (AC-1, AC-13, AC-16)', async ({
  browser,
  baseURL,
  data,
}) => {
  const first = await data.school()
  const second = await data.school()
  const paused = await data.school('suspended')
  const closed = await data.school('closed')
  const many = await data.account()
  await data.member({
    schoolId: first.id,
    userId: many.userId,
    role: 'teacher',
  })
  await data.member({ schoolId: second.id, userId: many.userId })
  await data.member({ schoolId: paused.id, userId: many.userId })
  await data.member({ schoolId: closed.id, userId: many.userId })
  const picker = await signedInContext(browser, baseURL ?? '', many)
  await expect(picker.page).toHaveURL(/\/velg-skole$/)
  const list = picker.page.getByRole('list', { name: 'Skolene dine' })
  await expect(list).toContainText(first.name)
  await expect(list).toContainText('Trafikklærer')
  await expect(list).toContainText('Satt på pause')
  await expect(list).toContainText('Nedlagt, kun lesing')

  await list.getByRole('link', { name: paused.name }).click()
  await expect(
    picker.page.getByRole('heading', { name: 'Skolen er satt på pause' }),
  ).toBeVisible()
  await open(picker.page, `/s/${closed.slug}`)
  await expect(picker.page.getByRole('status').first()).toContainText(
    'Skolen er avsluttet',
  )
  await picker.context.close()

  const none = await data.account()
  const alone = await signedInContext(browser, baseURL ?? '', none)
  await expect(alone.page).toHaveURL(/\/ingen-skole$/)
  // A typed /velg-skole with nothing to pick goes where sign in landed, never an empty list.
  await open(alone.page, '/velg-skole')
  await expect(alone.page).toHaveURL(/\/ingen-skole$/)
  await expect(alone.page.getByRole('link', { name: 'Konto' })).toBeVisible()
  await alone.page.getByRole('button', { name: 'Logg ut' }).click()
  await expect(alone.page).toHaveURL(/\/logg-inn$/)
  await alone.context.close()
})

// AC-16 (polish of 2026-10-23): a system admin has no school to pick, so /velg-skole goes to Admin.
// On a phone the school's facts strip there turns into rows, since "Organisasjonsnummer" is too
// long for half a phone (spec 0032, AC-17).
test('a system admin skips the empty picker, and a long label stacks the facts on a phone', async ({
  browser,
  baseURL,
  data,
}) => {
  const admin = await data.account()
  await data.systemAdmin(admin.userId)
  const school = await data.school()
  const { context, page } = await signedInContext(
    browser,
    baseURL ?? '',
    admin,
    { viewport: { width: 390, height: 844 } },
  )
  await open(page, '/velg-skole')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('list', { name: 'Skolene dine' })).toHaveCount(0)

  await open(page, `/admin/skoler/${school.id}`)
  const strip = page.locator('dl[data-band]')
  await expect(strip).toContainText('Organisasjonsnummer')
  const layout = await strip.evaluate((dl) => {
    const box = dl.getBoundingClientRect()
    return [...dl.children].map((cell) => {
      const label = cell.querySelector('dt')
      const range = document.createRange()
      if (label) range.selectNodeContents(label)
      return {
        width: cell.getBoundingClientRect().width / box.width,
        labelLines: label
          ? new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
              .size
          : 0,
      }
    })
  })
  expect(layout).toHaveLength(2)
  for (const cell of layout) {
    // Each fact takes the whole row, and no label breaks over a second line.
    expect(cell.width).toBeGreaterThan(0.99)
    expect(cell.labelLines).toBe(1)
  }

  // At desktop width the two facts sit side by side again.
  await page.setViewportSize({ width: 1280, height: 800 })
  const halves = await strip.evaluate((dl) => {
    const box = dl.getBoundingClientRect()
    return [...dl.children].map(
      (cell) => cell.getBoundingClientRect().width / box.width,
    )
  })
  for (const half of halves) expect(half).toBeLessThan(0.6)
  await context.close()
})

test('only the allowed auth endpoints answer, and no body carries a session token (AC-17)', async ({
  playwright,
  baseURL,
  data,
}) => {
  const account = await data.account()
  const api = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-real-ip': freshIp(), origin: baseURL ?? '' },
  })
  const signIn = await api.post('/api/auth/sign-in/email', {
    data: { email: account.email, password: account.password },
  })
  expect(signIn.status()).toBe(200)
  const token = (await api.storageState()).cookies
    .find((c) => c.name === 'better-auth.session_token')
    ?.value.split('.')[0]
  expect(token).toBeTruthy()
  expect(await signIn.text()).not.toContain(token ?? 'missing')

  for (const path of ['/api/auth/list-sessions', '/api/auth/get-session']) {
    expect((await api.get(path)).status(), path).toBe(404)
  }
  for (const path of [
    '/api/auth/change-email',
    '/api/auth/sign-up/email',
    '/api/auth/revoke-session',
    '/api/auth/update-user',
  ]) {
    expect((await api.post(path, { data: {} })).status(), path).toBe(404)
  }
  const konto = await api.get('/konto')
  expect(await konto.text()).not.toContain(token ?? 'missing')
  await api.dispose()
})
