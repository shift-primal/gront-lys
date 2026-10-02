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

test('the production build still serves the home page', async ({ request }) => {
  const res = await request.get('/')
  expect(res.status()).toBe(200)
  expect(await res.text()).toContain('Velkommen til Grønt Lys')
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
