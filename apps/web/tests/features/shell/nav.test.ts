import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type MemberRole, memberRoles } from '@gront-lys/core/tenancy'
import { describe, expect, it } from 'vitest'
import {
  listOwnerOf,
  type NavItem,
  navCount,
  navCountLabel,
  navCountText,
  navFor,
  navGroups,
  tabsFor,
} from '../../../src/features/shell/nav'

const routesDir = fileURLToPath(new URL('../../../src/routes', import.meta.url))

// Route files by path: index.tsx is '/', styleguide.tsx is '/styleguide', and both
// s/$schoolSlug/route.tsx and s/$schoolSlug/index.tsx are '/s/$schoolSlug'. A pathless layout
// folder (`_liste`) adds nothing to the path.
const routePaths = new Set(
  readdirSync(routesDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .map(
      (file) =>
        `/${file.replace(/\.tsx$/, '')}`
          .replace(/\/_[^/]+/g, '')
          .replace(/\/(index|route)$/, '') || '/',
    ),
)

const allItems: readonly NavItem[] = navGroups.flatMap(
  (group) => group.items as readonly NavItem[],
)

function labels(role: MemberRole) {
  return navFor(role).map((group) => ({
    group: group.label?.(),
    items: group.items.map((item) => item.label(role)),
  }))
}

function tabs(role: MemberRole) {
  return tabsFor(role).map((tab) =>
    tab.kind === 'link' ? tab.item.label(role) : tab.kind,
  )
}

describe('navGroups', () => {
  it('lists only routes that exist', () => {
    for (const item of allItems)
      expect(routePaths.has(item.to), item.to).toBe(true)
  })

  it('never lists the styleguide', () => {
    expect(allItems.map((item) => item.to as string)).not.toContain(
      '/styleguide',
    )
  })

  it('lists each route once, so only one item can be the current page', () => {
    const destinations = allItems.map((item) => item.to as string)
    expect(new Set(destinations).size).toBe(destinations.length)
  })

  it('gives each item its own plain label for every role that sees it', () => {
    for (const role of [
      'faglig_leder',
      'deputy_lead',
      'teacher',
      'office',
    ] as const) {
      const names = navFor(role).flatMap((g) =>
        g.items.map((i) => i.label(role)),
      )
      for (const name of names) expect(name.length).toBeGreaterThan(0)
      expect(new Set(names).size, role).toBe(names.length)
    }
  })

  // Spec 0032, AC-6: each role sees only its items, and a group with none for the role is hidden.
  it('groups the menu by role: the faglig leder all but Mitt kort, the others their own, office in one group', () => {
    expect(labels('faglig_leder')).toEqual([
      { group: undefined, items: ['I dag', 'Saker'] },
      {
        group: 'Plan og folk',
        items: ['Årsplan', 'Lærere', 'Møter', 'Personer'],
      },
      { group: 'Skolen', items: ['Skoleinformasjon', 'Logg'] },
    ])
    for (const role of ['deputy_lead', 'teacher'] as const) {
      expect(labels(role)).toEqual([
        { group: undefined, items: ['I dag', 'Saker'] },
        { group: 'Plan og folk', items: ['Min plan', 'Møter', 'Mitt kort'] },
      ])
    }
    // A group with one item for the role joins the top group, so no heading names a lone entry.
    expect(labels('office')).toEqual([
      { group: undefined, items: ['I dag', 'Saker', 'Møter'] },
    ])
  })

  // Spec 0032, AC-6: for any role, a labelled group holds at least two items, and folding a lone
  // item into the top group neither drops nor repeats an item the role sees.
  it.each(memberRoles)(
    'gives %s no labelled group of one item, and every item once',
    (role) => {
      const groups = navFor(role)
      for (const group of groups.filter((g) => g.key !== 'top')) {
        expect(group.items.length, group.key).toBeGreaterThan(1)
      }
      const shown = groups.flatMap((group) => group.items)
      const seen = allItems.filter((item) => item.roles.includes(role))
      expect(new Set(shown).size).toBe(shown.length)
      expect([...shown].sort((a, b) => a.to.localeCompare(b.to))).toEqual(
        [...seen].sort((a, b) => a.to.localeCompare(b.to)),
      )
    },
  )

  // The top group keeps its own items first; a joined item comes after them.
  it("puts a joined item after the top group's own items", () => {
    const [top] = navFor('office')
    expect(top?.key).toBe('top')
    expect(top?.items.map((item) => item.label('office'))).toEqual([
      'I dag',
      'Saker',
      'Møter',
    ])
  })

  // Spec 0032, AC-8: five tabs by role, Meld in the middle, Meny last.
  it('chooses the five phone tabs by role', () => {
    expect(tabs('faglig_leder')).toEqual([
      'I dag',
      'Saker',
      'meld',
      'Årsplan',
      'menu',
    ])
    expect(tabs('deputy_lead')).toEqual([
      'I dag',
      'Saker',
      'meld',
      'Min plan',
      'menu',
    ])
    expect(tabs('teacher')).toEqual([
      'I dag',
      'Saker',
      'meld',
      'Mitt kort',
      'menu',
    ])
    expect(tabs('office')).toEqual(['I dag', 'Saker', 'meld', 'Møter', 'menu'])
  })

  it('gives every tab a route the role may open', () => {
    for (const role of [
      'faglig_leder',
      'deputy_lead',
      'teacher',
      'office',
    ] as const) {
      for (const tab of tabsFor(role)) {
        if (tab.kind === 'link') expect(tab.item.roles, role).toContain(role)
      }
    }
  })

  // Spec 0032, AC-10: only I dag carries the count, and its words count right.
  it('shows the Neste count on I dag only', () => {
    const [today, cases] = allItems
    if (!today || !cases) throw new Error('no nav items')
    expect(navCount(today, { inboxCount: 3 })).toBe(3)
    expect(navCount(today, undefined)).toBe(0)
    expect(navCount(cases, { inboxCount: 3 })).toBe(0)
    expect(navCountLabel(1)).toBe('1 venter på deg')
    expect(navCountLabel(3)).toBe('3 venter på deg')
  })

  it('caps the count text at 99+', () => {
    expect(navCountText(99)).toBe('99')
    expect(navCountText(100)).toBe('99+')
  })

  // Spec 0032, AC-16: a record opened from I dag or Møter marks that list, not Saker.
  it('marks the list a record was opened from as the current place', () => {
    const record = '/s/skole/saker/AVV-2'
    expect(listOwnerOf({ pathname: record, search: { fra: 'i-dag' } })).toBe(
      '/s/$schoolSlug/i-dag',
    )
    expect(listOwnerOf({ pathname: record, search: { fra: 'moter' } })).toBe(
      '/s/$schoolSlug/moter',
    )
    expect(listOwnerOf({ pathname: record, search: {} })).toBeUndefined()
    expect(
      listOwnerOf({ pathname: record, search: { fra: 'toString' } }),
    ).toBeUndefined()
    // Only a record: a form's `fra` is the case it starts from.
    expect(
      listOwnerOf({
        pathname: '/s/skole/meld/tiltak',
        search: { fra: 'i-dag' },
      }),
    ).toBeUndefined()
    expect(
      listOwnerOf({ pathname: '/s/skole/saker', search: { fra: 'i-dag' } }),
    ).toBeUndefined()
  })
})
