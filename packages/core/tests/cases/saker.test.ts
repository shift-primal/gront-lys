import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import type { ListedCase } from '../../src/cases/list.ts'
import {
  caseUrgencyKey,
  type SakerKey,
  sakerCursor,
  sakerCursorFor,
  sakerFilterCount,
  sakerFilters,
  sakerKinds,
  sakerKindsFor,
  sakerRow,
} from '../../src/cases/saker.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const reporterId = '0199a1b2-0000-7000-8000-00000000000c'
const officeId = '0199a1b2-0000-7000-8000-00000000000f'

function member(memberId: string, role: MemberActor['role']): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'tea_deviation',
    number: 3,
    title: 'Ikke meldt inn, B, 12.10.2026',
    stage: 'new',
    step: 'reported',
    severity: undefined,
    classLabel: 'Klasse B',
    area: undefined,
    audience: 'standard',
    category: 'not_registered',
    ownerMemberId: leaderId,
    ownerName: 'Liv Leder',
    dueOn: '2026-10-16',
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    closedAt: undefined,
    createdAt: new Date('2026-10-13T08:00:00Z'),
    people: [{ memberId: reporterId, role: 'reporter' }],
    reporterName: 'Rita Melder',
    sectionValues: { report: { registrationType: 'backfill' } },
    ...extra,
  }
}

// Spec 0032, AC-14: one Saker row of any kind, its reference as stored.
describe('sakerRow', () => {
  it('carries the spine a row shows, the reference in its stored form', () => {
    expect(sakerRow(member(leaderId, 'faglig_leder'), listed())).toEqual({
      reference: 'TEA-3',
      kind: 'tea_deviation',
      title: 'Ikke meldt inn, B, 12.10.2026',
      stepKey: 'reported',
      stage: 'new',
      dueOn: '2026-10-16',
      backfill: true,
      ownerName: 'Liv Leder',
    })
  })

  it('shows a historic TEA registration only to a reader of its report (spec 0021, AC-5)', () => {
    expect(sakerRow(member(officeId, 'office'), listed()).backfill).toBe(false)
  })

  it('never marks another kind as backfilled', () => {
    const row = sakerRow(
      member(leaderId, 'faglig_leder'),
      listed({ type: 'follow_up', step: 'open', category: undefined }),
    )
    expect(row).toMatchObject({ reference: 'TIL-3', backfill: false })
  })
})

// Spec 0032, AC-14: the order and the cursor of Saker.
describe('caseUrgencyKey', () => {
  const today = '2026-10-22'
  const open = (dueOn: string | undefined, number: number) =>
    caseUrgencyKey(
      { stage: 'in_progress', dueOn, closedAt: undefined, number },
      today,
    )
  const closed = (at: string, number: number) =>
    caseUrgencyKey(
      { stage: 'closed', dueOn: undefined, closedAt: new Date(at), number },
      today,
    )
  const byKey = (a: SakerKey, b: SakerKey) => {
    for (let i = 0; i < 4; i++) {
      const d = (a[i] ?? 0) - (b[i] ?? 0)
      if (d !== 0) return d
    }
    return 0
  }

  it('puts overdue first, then by due date, undated last, then newest', () => {
    const keys = {
      soon: open('2026-10-24', 1),
      undatedOld: open(undefined, 2),
      overdue: open('2026-10-20', 3),
      undatedNew: open(undefined, 4),
      later: open('2026-11-30', 5),
      today: open('2026-10-22', 6),
    }
    const order = Object.entries(keys)
      .sort(([, a], [, b]) => byKey(a, b))
      .map(([name]) => name)
    expect(order).toEqual([
      'overdue',
      'today',
      'soon',
      'later',
      'undatedNew',
      'undatedOld',
    ])
  })

  it('puts every open case before every closed one, the latest closed first', () => {
    const keys = [
      closed('2026-10-01T10:00:00Z', 7),
      open(undefined, 1),
      closed('2026-10-21T10:00:00Z', 2),
    ].sort(byKey)
    expect(keys.map((k) => -k[3])).toEqual([1, 2, 7])
  })

  it('treats a cancelled case as closed', () => {
    expect(
      caseUrgencyKey(
        {
          stage: 'cancelled',
          dueOn: '2026-10-01',
          closedAt: new Date('2026-10-02T00:00:00Z'),
          number: 9,
        },
        today,
      )[0],
    ).toBe(1)
  })
})

describe('sakerFilters', () => {
  it('falls back to the default for anything it does not know', () => {
    expect(
      sakerFilters.parse({
        type: 'xyz',
        status: 'new',
        owner: 'you',
        class: 'b;drop',
      }),
    ).toEqual({ status: 'open', owner: 'all' })
  })

  it('counts the sheet filters away from their default, never the kind', () => {
    expect(
      sakerFilterCount({ type: 'tea', status: 'open', owner: 'all' }),
    ).toBe(0)
    expect(
      sakerFilterCount({ status: 'closed', owner: 'me', class: '_none' }),
    ).toBe(3)
  })

  it('hides Hospitering from office only', () => {
    expect(sakerKindsFor('office')).not.toContain('hos')
    expect(sakerKindsFor('teacher')).toEqual(sakerKinds)
  })
})

describe('sakerCursor', () => {
  const filters = { type: 'tea', status: 'open', owner: 'all' } as const
  const cursor = {
    key: [0, 1, 20_388, -3] as const,
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    filters,
  }

  it('keeps a cursor made for the same filters', () => {
    expect(sakerCursorFor(sakerCursor.parse(cursor), filters)).toEqual(cursor)
  })

  it('starts on page one for another filter set or a malformed cursor', () => {
    expect(
      sakerCursorFor(sakerCursor.parse(cursor), { ...filters, owner: 'me' }),
    ).toBeUndefined()
    expect(sakerCursor.parse({ key: [0], id: 'x', filters })).toBeUndefined()
  })
})
