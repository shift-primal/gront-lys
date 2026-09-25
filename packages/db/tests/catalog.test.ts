import { describe, expect, it } from 'vitest'
import { type CatalogTable, catalogProblems } from '../src/catalog.ts'

const complete: CatalogTable = {
  table: 'case',
  hasSchoolId: true,
  rlsEnabled: true,
  rlsForced: true,
  hasAppPolicy: true,
  hasSchoolScopeKey: true,
  hasTouchTrigger: true,
  appCanSelect: true,
}

const plain = {
  hasSchoolId: false,
  rlsEnabled: false,
  rlsForced: false,
  hasAppPolicy: false,
  hasSchoolScopeKey: false,
  hasTouchTrigger: false,
  appCanSelect: true,
}

describe('catalogProblems', () => {
  it('passes a school table built with the full recipe', () => {
    expect(catalogProblems([complete])).toEqual([])
  })

  it.each([
    ['rlsEnabled', 'case: RLS is not enabled'],
    ['rlsForced', 'case: RLS is not forced'],
    ['hasAppPolicy', 'case: no policy for gront_lys_app'],
    ['hasSchoolScopeKey', 'case: no unique (school_id, id) key'],
    ['hasTouchTrigger', 'case: no app_touch_row trigger'],
    ['appCanSelect', 'case: gront_lys_app has no SELECT grant'],
  ] as const)('flags a school table without %s', (field, problem) => {
    expect(catalogProblems([{ ...complete, [field]: false }])).toEqual([
      problem,
    ])
  })

  it('lists every missing piece of a bare table with school_id', () => {
    const bare = {
      ...plain,
      table: 'throwaway',
      hasSchoolId: true,
      appCanSelect: false,
    }
    expect(catalogProblems([bare])).toHaveLength(6)
  })

  it('allows the listed account and reference tables to skip RLS', () => {
    const tables = ['user', 'system_admin', 'licence_class'].map((table) => ({
      ...plain,
      table,
    }))
    expect(catalogProblems(tables)).toEqual([])
  })

  it('flags any other table without RLS', () => {
    expect(catalogProblems([{ ...plain, table: 'notes' }])).toEqual([
      'notes: has no RLS and is not on the list of tables allowed to skip it',
    ])
  })
})
