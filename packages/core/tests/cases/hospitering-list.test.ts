import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import {
  hospiteringCaseListFilters,
  hospiteringListFilters,
  hospiteringListRow,
  hospiteringListStatus,
  hospiteringListStepsOf,
  hospiteringPeopleIds,
} from '../../src/cases/hospitering-list.ts'
import type { ListedCase } from '../../src/cases/list.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const teacherId = '0199a1b2-0000-7000-8000-00000000000b'
const deputyId = '0199a1b2-0000-7000-8000-00000000000c'

function member(memberId: string, role: MemberActor['role']): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'hospitering',
    number: 4,
    title: 'Faglig leders hospitering 20.10.2026',
    stage: 'new',
    step: 'planned',
    severity: undefined,
    dueOn: '2026-10-20',
    classLabel: 'B',
    area: undefined,
    audience: 'standard',
    category: 'leader',
    ownerMemberId: leaderId,
    ownerName: 'Olga Leder',
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    closedAt: undefined,
    createdAt: new Date('2026-10-01T08:00:00Z'),
    people: [
      { memberId: leaderId, role: 'reporter' },
      { memberId: leaderId, role: 'observer' },
      { memberId: deputyId, role: 'observer' },
      { memberId: teacherId, role: 'observed' },
    ],
    reporterName: 'Olga Leder',
    ...extra,
  }
}

const names = new Map<string, string | undefined>([
  [leaderId, 'Olga Leder'],
  [teacherId, 'Per Lærer'],
  [deputyId, undefined],
])

describe('hospiteringListRow (spec 0026, AC-8)', () => {
  it('gives the HOS reference, the date, the kind, the class, the step and the people', () => {
    expect(
      hospiteringListRow(member(teacherId, 'teacher'), {
        listed: listed(),
        names,
      }),
    ).toEqual({
      reference: 'HOS-4',
      dueOn: '2026-10-20',
      category: 'leader',
      classLabel: 'B',
      stage: 'new',
      step: 'planned',
      people: {
        observed: ['Per Lærer'],
        observers: ['Olga Leder', undefined],
      },
    })
  })

  it('reads the names of the observed and the observers of a page once', () => {
    expect(hospiteringPeopleIds([listed(), listed({ number: 5 })])).toEqual([
      leaderId,
      deputyId,
      teacherId,
    ])
  })
})

describe('hospiteringCaseListFilters (spec 0026, AC-8)', () => {
  it('lists the open steps under Kommende earliest first, and the rest under Tidligere latest first', () => {
    const upcoming = hospiteringCaseListFilters(
      hospiteringListFilters.parse({}),
      { role: 'teacher' },
    )
    expect(upcoming.direction).toBe('asc')
    expect(upcoming.filters.stages).toEqual(['new', 'in_progress'])
    expect(hospiteringListStepsOf('kommende')).toEqual(['planned', 'observed'])
    const past = hospiteringCaseListFilters(
      hospiteringListFilters.parse({ tab: 'tidligere' }),
      { role: 'teacher' },
    )
    expect(past.direction).toBe('desc')
    expect(past.filters.stages).toEqual(['closed', 'cancelled'])
  })

  it('filters by the observed teacher for leaders, and ignores it for a teacher', () => {
    const filters = hospiteringListFilters.parse({ teacher: teacherId })
    expect(
      hospiteringCaseListFilters(filters, { role: 'faglig_leder' }).filters
        .personAs,
    ).toEqual({ memberId: teacherId, roles: ['observed'] })
    expect(
      hospiteringCaseListFilters(filters, { role: 'deputy_lead' }).filters
        .personAs,
    ).toEqual({ memberId: teacherId, roles: ['observed'] })
    expect(
      hospiteringCaseListFilters(filters, { role: 'teacher' }).filters.personAs,
    ).toBeUndefined()
  })

  it('falls back to the defaults on unknown values, and drops a status outside the tab', () => {
    expect(
      hospiteringListFilters.parse({
        tab: 'x',
        status: 'x',
        category: 'x',
        teacher: 'x',
      }),
    ).toEqual({
      tab: 'kommende',
      status: undefined,
      category: undefined,
      teacher: undefined,
    })
    expect(
      hospiteringListStatus({ tab: 'kommende', status: 'closed' }),
    ).toBeUndefined()
    expect(hospiteringListStatus({ tab: 'tidligere', status: 'closed' })).toBe(
      'closed',
    )
  })
})
