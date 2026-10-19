import { describe, expect, it } from 'vitest'
import {
  type CatalogFunction,
  type CatalogTable,
  catalogProblems,
  definerFunctionProblems,
  requiredRestrictivePolicies,
} from '../src/catalog.ts'

const complete: CatalogTable = {
  table: 'case',
  hasSchoolId: true,
  rlsEnabled: true,
  rlsForced: true,
  hasPolicy: true,
  hasAppPolicy: true,
  appPolicyAlwaysTrue: false,
  appOpenCommands: ['a', 'd', 'w'],
  restrictivePolicies: [],
  restrictiveCheckTrue: [],
  hasSchoolScopeKey: true,
  hasTouchTrigger: true,
  appCanSelect: true,
  appPrivileges: ['SELECT'],
  appUpdateColumns: [],
  appSelectColumns: [],
  platformPrivileges: [],
  platformUpdateColumns: [],
  hasAppendOnlyTrigger: false,
}

const plain = {
  hasSchoolId: false,
  rlsEnabled: false,
  rlsForced: false,
  hasPolicy: false,
  hasAppPolicy: false,
  appPolicyAlwaysTrue: false,
  appOpenCommands: [],
  restrictivePolicies: [],
  restrictiveCheckTrue: [],
  hasSchoolScopeKey: false,
  hasTouchTrigger: false,
  appCanSelect: true,
  appPrivileges: ['SELECT'],
  appUpdateColumns: [],
  appSelectColumns: [],
  platformPrivileges: [],
  platformUpdateColumns: [],
  hasAppendOnlyTrigger: false,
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
    expect(catalogProblems([bare])).toHaveLength(9)
  })

  it.each([
    ['a', 'INSERT'],
    ['w', 'UPDATE'],
    ['d', 'DELETE'],
  ])(
    'flags a school table without the restrictive open school policy for %s (AC-10, AC-22)',
    (cmd, label) => {
      const table = {
        ...complete,
        appOpenCommands: complete.appOpenCommands.filter((c) => c !== cmd),
      }
      expect(catalogProblems([table])).toEqual([
        `case: no restrictive open school policy for ${label}`,
      ])
    },
  )

  it('flags school without its two open school policies, named', () => {
    const school = {
      ...plain,
      table: 'school',
      rlsEnabled: true,
      rlsForced: true,
      hasPolicy: true,
      hasAppPolicy: true,
    }

    expect(catalogProblems([school])).toEqual([
      'school: no restrictive policy school_app_open_update',
      'school: no restrictive policy school_platform_open_update',
    ])
    const both = ['school_app_open_update', 'school_platform_open_update']
    expect(
      catalogProblems([
        { ...school, restrictivePolicies: both, restrictiveCheckTrue: both },
      ]),
    ).toEqual([])
  })

  it('flags a school open policy whose WITH CHECK is not true (AC-14)', () => {
    const both = ['school_app_open_update', 'school_platform_open_update']
    const school = {
      ...plain,
      table: 'school',
      rlsEnabled: true,
      rlsForced: true,
      hasPolicy: true,
      hasAppPolicy: true,
      restrictivePolicies: both,
      restrictiveCheckTrue: ['school_app_open_update'],
    }
    expect(catalogProblems([school])).toEqual([
      'school: restrictive policy school_platform_open_update lacks WITH CHECK (true)',
    ])
  })

  it('flags a case table that lost a visibility policy (spec 0004, AC-16)', () => {
    const caseFile = {
      ...complete,
      table: 'case_file',
      restrictivePolicies: [
        'case_file_app_visible_select',
        'case_file_app_visible_update',
      ],
    }
    expect(catalogProblems([caseFile])).toEqual([])
    expect(
      catalogProblems([
        { ...caseFile, restrictivePolicies: ['case_file_app_visible_update'] },
      ]),
    ).toEqual(['case_file: no restrictive policy case_file_app_visible_select'])
  })

  it('flags a case link table that lost a visibility policy, and lets it delete (spec 0019, AC-9)', () => {
    const caseLink = {
      ...complete,
      table: 'case_link',
      appPrivileges: ['DELETE', 'INSERT', 'SELECT'],
      restrictivePolicies: [
        'case_link_app_visible_delete',
        'case_link_app_visible_insert',
        'case_link_app_visible_select',
      ],
    }
    expect(catalogProblems([caseLink])).toEqual([])
    expect(
      catalogProblems([
        {
          ...caseLink,
          restrictivePolicies: [
            'case_link_app_visible_insert',
            'case_link_app_visible_select',
          ],
        },
      ]),
    ).toEqual(['case_link: no restrictive policy case_link_app_visible_delete'])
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

describe('definerFunctionProblems (AC-10)', () => {
  const safe: CatalogFunction = {
    name: 'app_school_is_closed',
    ownerBypassesRls: true,
    hasSearchPath: true,
    publicCanExecute: false,
  }

  it('passes a function owned by a role that bypasses RLS, with a pinned search_path and no PUBLIC grant', () => {
    expect(definerFunctionProblems([safe])).toEqual([])
  })

  it('flags an owner that cannot bypass RLS, which would see no rows and fail open', () => {
    expect(
      definerFunctionProblems([{ ...safe, ownerBypassesRls: false }]),
    ).toEqual([
      'app_school_is_closed(): SECURITY DEFINER, but its owner cannot bypass RLS',
    ])
  })

  it('flags a missing search_path and a PUBLIC EXECUTE grant', () => {
    expect(
      definerFunctionProblems([
        { ...safe, hasSearchPath: false, publicCanExecute: true },
      ]),
    ).toEqual([
      'app_school_is_closed(): SECURITY DEFINER without a pinned search_path',
      'app_school_is_closed(): SECURITY DEFINER and executable by PUBLIC',
    ])
  })
})

describe('catalog grant rules (spec 0003, AC-7, AC-13)', () => {
  const timeline: CatalogTable = {
    ...complete,
    table: 'case_event',
    restrictivePolicies: requiredRestrictivePolicies.case_event ?? [],
    appPrivileges: ['INSERT', 'SELECT'],
    appUpdateColumns: [
      'body',
      'reason',
      'redacted_at',
      'redacted_by_member_id',
      'redaction_reason',
    ],
    hasAppendOnlyTrigger: true,
  }

  it('passes the timeline with its trigger and the redaction columns only', () => {
    expect(catalogProblems([timeline])).toEqual([])
  })

  it('catches a timeline without its trigger, or with a DELETE or wider UPDATE for either role', () => {
    expect(
      catalogProblems([
        {
          ...timeline,
          hasAppendOnlyTrigger: false,
          appPrivileges: ['DELETE', 'INSERT', 'SELECT'],
          appUpdateColumns: [...timeline.appUpdateColumns, 'kind'],
          platformPrivileges: ['UPDATE'],
        },
      ]),
    ).toEqual([
      'case_event: gront_lys_app may DELETE, and the table is not in tablesAppMayDelete',
      'case_event: no case_event_append_only trigger',
      'case_event: gront_lys_app may DELETE',
      'case_event: gront_lys_app may UPDATE more than the redaction columns',
      'case_event: gront_lys_platform may UPDATE more than the redaction columns',
    ])
  })

  it('lets the app role delete only from tablesAppMayDelete', () => {
    expect(
      catalogProblems([
        {
          ...complete,
          table: 'case_person',
          restrictivePolicies: requiredRestrictivePolicies.case_person ?? [],
          appPrivileges: ['DELETE', 'SELECT'],
        },
        { ...complete, table: 'member', appPrivileges: ['SELECT', 'TRUNCATE'] },
      ]),
    ).toEqual([
      'member: gront_lys_app may DELETE, and the table is not in tablesAppMayDelete',
    ])
  })

  it('lets the app role only read and insert an append only log (spec 0006, AC-11)', () => {
    const log: CatalogTable = {
      ...plain,
      table: 'account_event',
      rlsEnabled: true,
      rlsForced: true,
      hasPolicy: true,
      hasAppPolicy: true,
      appPrivileges: ['INSERT', 'SELECT'],
    }
    expect(catalogProblems([log])).toEqual([])
    expect(
      catalogProblems([
        { ...log, appPrivileges: ['DELETE', 'INSERT', 'SELECT'] },
        { ...log, appUpdateColumns: ['ip_address'] },
      ]),
    ).toEqual([
      'account_event: gront_lys_app may UPDATE or DELETE an append only log',
      'account_event: gront_lys_app may UPDATE or DELETE an append only log',
    ])
  })

  it('lets the app role read only the school log columns of a platform log (spec 0016, AC-7)', () => {
    const log: CatalogTable = {
      ...plain,
      table: 'platform_event',
      hasSchoolId: true,
      rlsEnabled: true,
      rlsForced: true,
      hasPolicy: true,
      hasAppPolicy: true,
      appPrivileges: [],
      appSelectColumns: ['created_at', 'id', 'kind', 'member_id', 'school_id'],
      platformPrivileges: ['INSERT', 'SELECT'],
      hasAppendOnlyTrigger: true,
    }
    expect(catalogProblems([log])).toEqual([])
    expect(
      catalogProblems([
        {
          ...log,
          appSelectColumns: [...log.appSelectColumns, 'actor_user_id'],
        },
        { ...log, appPrivileges: ['SELECT'] },
      ]),
    ).toEqual([
      'platform_event: gront_lys_app may read more of a platform log than the school log shows',
      'platform_event: gront_lys_app may touch a platform log',
    ])
  })
})
