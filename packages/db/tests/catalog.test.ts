import { describe, expect, it } from 'vitest'
import { type CatalogTable, catalogProblems } from '../src/catalog.ts'

const complete: CatalogTable = {
  table: 'case',
  hasSchoolId: true,
  rlsEnabled: true,
  rlsForced: true,
  hasPolicy: true,
  hasAppPolicy: true,
  appPolicyAlwaysTrue: false,
  hasSchoolScopeKey: true,
  hasTouchTrigger: true,
  appCanSelect: true,
}

const plain = {
  hasSchoolId: false,
  rlsEnabled: false,
  rlsForced: false,
  hasPolicy: false,
  hasAppPolicy: false,
  appPolicyAlwaysTrue: false,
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

  it('still demands the full recipe when a listed table gains a school_id', () => {
    const problems = catalogProblems([
      { ...plain, table: 'user', hasSchoolId: true },
    ])

    expect(problems).toContain('user: RLS is not enabled')
    expect(problems).toContain('user: no policy for gront_lys_app')
  })

  it('accepts a table without school_id that has its own forced RLS and a policy', () => {
    expect(
      catalogProblems([
        {
          ...plain,
          table: 'account_event',
          rlsEnabled: true,
          rlsForced: true,
          hasPolicy: true,
        },
      ]),
    ).toEqual([])
  })

  it('flags a table without school_id whose RLS is not forced and has no policy', () => {
    expect(
      catalogProblems([{ ...plain, table: 'notes', rlsEnabled: true }]),
    ).toEqual([
      'notes: RLS is not forced',
      'notes: RLS is enabled but has no policy',
    ])
  })

  it.each([
    ['a school table', complete],
    [
      'a table without school_id',
      {
        ...plain,
        table: 'case',
        rlsEnabled: true,
        rlsForced: true,
        hasPolicy: true,
      },
    ],
  ])(
    'flags a policy that lets the app role through with true on %s',
    (_kind, table) => {
      expect(
        catalogProblems([{ ...table, appPolicyAlwaysTrue: true }]),
      ).toEqual([
        'case: a policy lets gront_lys_app through with a condition of true',
      ])
    },
  )

  it('reports the problems of every table in one pass', () => {
    const problems = catalogProblems([
      { ...complete, table: 'case', hasTouchTrigger: false },
      complete,
      { ...plain, table: 'notes' },
    ])

    expect(problems).toEqual([
      'case: no app_touch_row trigger',
      'notes: has no RLS and is not on the list of tables allowed to skip it',
    ])
  })
})
