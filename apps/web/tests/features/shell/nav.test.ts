import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  navFor,
  navHref,
  navItems,
  navTitle,
} from '../../../src/features/shell/nav'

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
    const [inbox] = navItems
    if (!inbox) throw new Error('no nav items')
    expect(navHref(inbox, 'trafikkskolen')).toBe('/s/trafikkskolen/innboks')
    expect(navTitle('/s/trafikkskolen/innboks/', 'trafikkskolen')).toBe(
      'Innboks',
    )
    expect(navTitle('/konto')).toBe('Grønt Lys')
  })

  // Spec 0007, AC-8: Innboks and Meld avvik for every role, until Oversikt arrives with #29.
  it('shows Innboks and Meld avvik to every role', () => {
    for (const role of [
      'faglig_leder',
      'deputy_lead',
      'teacher',
      'office',
    ] as const) {
      expect(navFor(role).map((item) => item.label())).toEqual([
        'Innboks',
        'Meld avvik',
      ])
    }
  })
})
