import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { navItems } from '../../../src/features/shell/nav'

const routesDir = fileURLToPath(new URL('../../../src/routes', import.meta.url))

// Route files by path, e.g. index.tsx is '/' and styleguide.tsx is '/styleguide'.
const routePaths = new Set(
  readdirSync(routesDir)
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => file.replace(/\.tsx$/, ''))
    .map((name) => (name === 'index' ? '/' : `/${name}`)),
)

describe('navItems', () => {
  it('lists only routes that exist', () => {
    for (const item of navItems)
      expect(routePaths.has(item.to), item.to).toBe(true)
  })

  it('never lists the styleguide', () => {
    expect(navItems.map((item) => item.to as string)).not.toContain(
      '/styleguide',
    )
  })

  it('gives every item a plain label', () => {
    for (const item of navItems) expect(item.label().length).toBeGreaterThan(0)
  })
})
