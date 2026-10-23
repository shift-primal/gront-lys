import { expect, open, test } from './support/fixtures'

// The public pages (spec 0027): the landing page, the three legal pages, robots.txt, the sitemap,
// the meta tags that keep everything else out of search engines, and the links from sign in.

const legalPages = [
  { path: '/personvern', title: 'Personvernerklæring' },
  { path: '/vilkar', title: 'Vilkår for bruk' },
  { path: '/databehandleravtale', title: 'Databehandleravtale' },
] as const

function meta(page: import('@playwright/test').Page, key: string) {
  return page.locator(`meta[name="${key}"], meta[property="${key}"]`)
}

test('a signed out visit to / shows the landing page with its metadata (AC-1, AC-9)', async ({
  page,
  baseURL,
}) => {
  await open(page, '/')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Se hva som haster. Vis hva som er gjort.',
  )
  await expect(page).toHaveTitle(
    'Oversikt over pliktene til faglig leder på trafikkskolen – Grønt Lys',
  )
  await expect(meta(page, 'description')).toHaveAttribute(
    'content',
    /^Grønt Lys samler/,
  )
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${baseURL}/`,
  )
  await expect(meta(page, 'og:image')).toHaveAttribute(
    'content',
    `${baseURL}/social-card.png`,
  )
  await expect(meta(page, 'twitter:card')).toHaveAttribute(
    'content',
    'summary_large_image',
  )
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    '/favicon.svg',
  )
  await expect(
    page.getByRole('figure', { name: 'Eksempel på I dag', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Ta kontakt' }),
  ).toBeVisible()
  // With no contact email yet, "Ta kontakt" leads to the closing band and its "Mangler" box.
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Ta kontakt' }),
  ).toHaveAttribute('href', '#kontakt')

  await page
    .getByRole('main')
    .getByRole('link', { name: 'Logg inn' })
    .first()
    .click()
  await expect(page).toHaveURL(/\/logg-inn$/)
})

test('the description of every public page fits a search result (AC-9)', async ({
  page,
}) => {
  for (const path of ['/', ...legalPages.map((p) => p.path)]) {
    await page.goto(path)
    const content = await meta(page, 'description').getAttribute('content')
    expect(content?.length, path).toBeGreaterThan(50)
    expect(content?.length, path).toBeLessThanOrEqual(160)
  }
})

test('outside production every page says noindex, the public ones too (AC-8)', async ({
  page,
}) => {
  for (const path of ['/', '/personvern', '/logg-inn', '/finnes-ikke']) {
    await page.goto(path)
    await expect(meta(page, 'robots'), path).toHaveCount(1)
    await expect(meta(page, 'robots'), path).toHaveAttribute(
      'content',
      'noindex, nofollow',
    )
  }
})

test('robots.txt turns crawlers away outside production, and the sitemap is empty (AC-8)', async ({
  request,
}) => {
  const robots = await request.get('/robots.txt')
  expect(robots.status()).toBe(200)
  expect(robots.headers()['content-type']).toContain('text/plain')
  expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n')

  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  expect(sitemap.headers()['content-type']).toContain('application/xml')
  const xml = await sitemap.text()
  expect(xml).toContain('<urlset')
  expect(xml).not.toContain('<url>')
})

test('the social card and the favicon are served as files (AC-9)', async ({
  request,
}) => {
  const card = await request.get('/social-card.png')
  expect(card.status()).toBe(200)
  expect(card.headers()['content-type']).toBe('image/png')
  const icon = await request.get('/favicon.svg')
  expect(icon.status()).toBe(200)
  expect(icon.headers()['content-type']).toContain('image/svg+xml')
})

for (const legal of legalPages) {
  test(`${legal.path} shows its headings, the draft notice and the missing parts (AC-2 to AC-7)`, async ({
    page,
  }) => {
    await open(page, legal.path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      legal.title,
    )
    await expect(page).toHaveTitle(`${legal.title} – Grønt Lys`)
    await expect(page.getByText(/^Dette er et utkast\./)).toBeVisible()
    expect(
      await page.getByRole('heading', { level: 2 }).count(),
    ).toBeGreaterThan(5)
    await expect(page.getByText('Mangler:').first()).toBeVisible()
  })
}

test('the processor table names every processor and where it keeps data (AC-5)', async ({
  page,
}) => {
  await open(page, '/databehandleravtale')
  const table = page.getByRole('table', {
    name: 'Databehandlere og underleverandører',
  })
  for (const name of ['Neon', 'Railway', 'Sentry', 'Mailjet', 'Cloudflare']) {
    await expect(
      table.getByRole('rowheader', { name: new RegExp(name) }),
    ).toBeVisible()
  }
  await expect(table.getByRole('row')).toHaveCount(6)
  await expect(page.getByText(/AWS|Hetzner/)).toHaveCount(0)
})

test('the sign in page links privacy, terms and the agreement, and the brand links home (AC-10)', async ({
  page,
}) => {
  await open(page, '/logg-inn')
  const footer = page.getByRole('navigation', { name: 'Om Grønt Lys' })
  await footer.getByRole('link', { name: 'Personvern' }).click()
  await expect(page).toHaveURL(/\/personvern$/)
  await page
    .getByRole('navigation', { name: 'Om Grønt Lys' })
    .getByRole('link', { name: 'Vilkår' })
    .click()
  await expect(page).toHaveURL(/\/vilkar$/)
  await page
    .getByRole('navigation', { name: 'Om Grønt Lys' })
    .getByRole('link', { name: 'Databehandleravtale' })
    .click()
  await expect(page).toHaveURL(/\/databehandleravtale$/)
  await page
    .getByRole('banner')
    .getByRole('link', { name: 'Grønt Lys' })
    .click()
  await expect(page).toHaveURL(/\/$/)
})

test('an unknown path answers 404 with a link home and noindex (AC-11)', async ({
  page,
}) => {
  const answer = await page.goto('/finnes-ikke')
  expect(answer?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Fant ikke siden',
  )
  await page.getByRole('link', { name: 'Til forsiden' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('a signed in visit to / still goes to the landing target (AC-1)', async ({
  browser,
  baseURL,
  leader,
}) => {
  const context = await browser.newContext({
    baseURL,
    storageState: leader.storageState,
  })
  const page = await context.newPage()
  await page.goto('/')
  await page.waitForURL((url) => url.pathname !== '/')
  expect(new URL(page.url()).pathname).toMatch(/^\/(s\/|velg-skole)/)
  await context.close()
})
