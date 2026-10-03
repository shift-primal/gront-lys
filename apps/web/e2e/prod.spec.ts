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

test('the production build sends a signed out visit to the sign in page', async ({
  request,
}) => {
  const res = await request.get('/')
  expect(res.status()).toBe(200)
  expect(new URL(res.url()).pathname).toBe('/logg-inn')
  expect(await res.text()).toContain('Logg inn')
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
