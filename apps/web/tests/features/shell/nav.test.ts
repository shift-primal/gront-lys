import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { navHref, navItems, navTitle } from '../../../src/features/shell/nav'

const routesDir = fileURLToPath(new URL('../../../src/routes', import.meta.url))

// Route files by path: index.tsx is '/', styleguide.tsx is '/styleguide', and both
// s/$schoolSlug/route.tsx and s/$schoolSlug/index.tsx are '/s/$schoolSlug'.
const routePaths = new Set(
  readdirSync(routesDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .map(
      (file) =>
        `/${file.replace(/\.tsx$/, '')}`.replace(/\/(index|route)$/, '') || '/',
    ),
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

  it('lists each route once, so only one item can be the current page', () => {
    const destinations = navItems.map((item) => item.to as string)
    expect(new Set(destinations).size).toBe(destinations.length)
  })

  it('gives each item its own label, so links are told apart by name', () => {
    const labels = navItems.map((item) => item.label())
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('fills in the school slug, and titles the phone top bar from the current item', () => {
    const [home] = navItems
    if (!home) throw new Error('no nav items')
    expect(navHref(home, 'trafikkskolen')).toBe('/s/trafikkskolen')
    expect(navTitle('/s/trafikkskolen/', 'trafikkskolen')).toBe('Oversikt')
    expect(navTitle('/konto')).toBe('Grønt Lys')
  })
})
