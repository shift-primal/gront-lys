import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  navCount,
  navCountLabel,
  navCountText,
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
  // Spec 0010, AC-2: Personer, beside Innboks, for the faglig leder only.
  // Spec 0011, AC-1: Skolen after it, for the faglig leder only.
  // Spec 0018, AC-13: Avvik, after Innboks, for every role.
  // Spec 0019, AC-12: Tiltak, after Avvik, for every role.
  // Spec 0020, AC-14: Møter, after Tiltak, for every role.
  // Spec 0021, AC-10: TEA-avvik, after Møter, for every role.
  // Spec 0026, AC-8: Hospitering, after TEA-avvik, for all but office.
  // Spec 0025, AC-11, AC-13: Årsplan, after Skolen, for all but office ("Min plan" for teachers
  // and deputies).
  it('shows Innboks, Avvik, Tiltak, Møter, TEA-avvik and Meld avvik to every role, Hospitering and Årsplan to all but office, Personer, Skolen, Lærere and Logg to the faglig leder, and Mitt lærerkort to teachers and deputies', () => {
    expect(navFor('faglig_leder').map((item) => item.label())).toEqual([
      'Innboks',
      'Avvik',
      'Tiltak',
      'Møter',
      'TEA-avvik',
      'Hospitering',
      'Personer',
      'Skolen',
      'Årsplan',
      'Lærere',
      'Logg',
      'Meld avvik',
    ])
    for (const role of ['deputy_lead', 'teacher'] as const) {
      expect(navFor(role).map((item) => item.label())).toEqual([
        'Innboks',
        'Avvik',
        'Tiltak',
        'Møter',
        'TEA-avvik',
        'Hospitering',
        'Årsplan',
        'Mitt lærerkort',
        'Meld avvik',
      ])
    }
    expect(navFor('office').map((item) => item.label())).toEqual([
      'Innboks',
      'Avvik',
      'Tiltak',
      'Møter',
      'TEA-avvik',
      'Meld avvik',
    ])
  })

  // Spec 0007, AC-7: only Innboks carries the count, and its words count right.
  it('shows the inbox count on Innboks only', () => {
    const [inbox, people, report] = navItems.filter(
      (item) =>
        item.to !== '/s/$schoolSlug/avvik' &&
        item.to !== '/s/$schoolSlug/tiltak' &&
        item.to !== '/s/$schoolSlug/moter' &&
        item.to !== '/s/$schoolSlug/tea-avvik' &&
        item.to !== '/s/$schoolSlug/hospitering',
    )
    if (!inbox || !people || !report) throw new Error('no nav items')
    expect(navCount(people, { inboxCount: 3 })).toBe(0)
    expect(navCount(inbox, { inboxCount: 3 })).toBe(3)
    expect(navCount(inbox, undefined)).toBe(0)
    expect(navCount(report, { inboxCount: 3 })).toBe(0)
    expect(navCountLabel(1)).toBe('1 sak')
    expect(navCountLabel(3)).toBe('3 saker')
  })

  it('caps the pill text at 99+', () => {
    expect(navCountText(99)).toBe('99')
    expect(navCountText(100)).toBe('99+')
  })
})
