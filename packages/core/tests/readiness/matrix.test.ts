import { describe, expect, it } from 'vitest'
import {
  approvalsMatrix,
  type ReadinessAuthorisation,
  type ReadinessFacts,
  type ReadinessMember,
  readiness,
} from '../../src/readiness/index.ts'

const today = '2026-10-16'
let n = 0

// An authorisation in `code`, checked valid until `until`, or waiting with `'waiting'`.
function auth(
  code: string,
  until = '2029-12-31',
  endedOn?: string,
): ReadinessAuthorisation {
  n += 1
  return {
    id: `a-${n}`,
    classCode: code,
    version: 1,
    endedOn,
    specialEducationOn: undefined,
    checks:
      until !== 'waiting'
        ? [
            {
              id: `c-${n}`,
              confirmedAt: new Date('2026-10-01T10:00:00Z'),
              validUntil: until,
            },
          ]
        : [],
  }
}

function member(
  id: string,
  over: Partial<ReadinessMember> = {},
): ReadinessMember {
  return {
    id,
    role: 'teacher',
    status: 'active',
    employmentStatus: 'active',
    teachesFirstAid: false,
    approvalPeriod: { startsOn: '2027-01-01', endsOn: '2031-12-31' },
    continuingEducation: [],
    competences: [],
    authorisations: [],
    ...over,
  }
}

const licenceClasses: ReadinessFacts['licenceClasses'] = [
  { code: 'A2', deputyArea: 'mc', sortOrder: 4 },
  { code: 'B', deputyArea: undefined, sortOrder: 6 },
  { code: 'B78', deputyArea: undefined, sortOrder: 7 },
  { code: 'B96', deputyArea: undefined, sortOrder: 8 },
  { code: 'BE', deputyArea: undefined, sortOrder: 9 },
  { code: 'C', deputyArea: undefined, sortOrder: 12 },
]

function facts(
  offered: readonly string[],
  members: readonly ReadinessMember[],
): ReadinessFacts {
  return {
    licenceClasses,
    offered: offered.map((code) => ({ code, teaConfirmedOn: '2026-01-10' })),
    members,
    areaHolders: {},
    planLineMembers: members.map((m) => m.id),
    notice: undefined,
  }
}

const cellsOf = (f: ReadinessFacts, id: string, on = today) =>
  approvalsMatrix(f, on).rows.find((r) => r.memberId === id)?.cells ?? []

describe('approvals matrix columns (spec 0030, AC-4)', () => {
  it('lists the offered classes, then held ones the school does not offer, in class order, never B78', () => {
    const f = facts(
      ['BE', 'B', 'B78'],
      [
        member('t', {
          authorisations: [auth('C'), auth('A2', '2029-12-31', '2026-01-01')],
        }),
      ],
    )
    expect(approvalsMatrix(f, today).columns).toEqual([
      { code: 'B', offered: true },
      { code: 'BE', offered: true },
      { code: 'C', offered: false },
    ])
  })
})

describe('approvals matrix rows and cells (AC-3, AC-5, AC-6)', () => {
  it('keeps people at the school in a teaching role, with their period end', () => {
    const f = facts(
      ['B'],
      [
        member('leader', { role: 'faglig_leder' }),
        member('gone', { status: 'deactivated' }),
        member('left', { employmentStatus: 'left' }),
        member('office', { role: 'office' }),
        member('t', { approvalPeriod: undefined }),
      ],
    )
    expect(
      approvalsMatrix(f, today).rows.map((r) => [r.memberId, r.periodEndsOn]),
    ).toEqual([
      ['leader', '2031-12-31'],
      ['t', undefined],
    ])
  })

  it('shows each current row with its state and latest date, and no ended row', () => {
    const f = facts(
      ['B', 'BE', 'C', 'A2'],
      [
        member('t', {
          authorisations: [
            auth('C', '2026-01-01'),
            auth('B'),
            auth('BE', '2026-12-01'),
            auth('A2', 'waiting'),
            auth('B78', '2029-12-31', '2026-02-01'),
          ],
        }),
      ],
    )
    expect(
      cellsOf(f, 't').map((c) => [
        c.classCode,
        c.state,
        c.validUntil,
        c.noRight,
      ]),
    ).toEqual([
      ['A2', 'waiting', undefined, undefined],
      ['B', 'valid', '2029-12-31', undefined],
      ['BE', 'expiring', '2026-12-01', undefined],
      ['C', 'expired', '2026-01-01', undefined],
    ])
  })
})

describe('no right to teach (AC-7, AC-11)', () => {
  const ended = { startsOn: '2025-01-01', endsOn: '2026-12-31' }
  const after = '2027-01-01'

  it('marks every active class when the general part is missing after the end, as the board does', () => {
    const f = facts(
      ['B', 'C'],
      [
        member('leader', {
          role: 'faglig_leder',
          approvalPeriod: ended,
          authorisations: [auth('B', '2031-12-31'), auth('C', '2031-12-31')],
        }),
      ],
    )
    expect(cellsOf(f, 'leader', after).map((c) => c.noRight)).toEqual([
      'tlf_19_1',
      'tlf_19_1',
    ])
    expect(
      readiness(f, after).classes.map((c) => [c.code, c.cover.by]),
    ).toEqual([
      ['B', 'none'],
      ['C', 'none'],
    ])
  })

  it('marks only the group’s classes when a class group part is missing', () => {
    const f = facts(
      ['B', 'A2'],
      [
        member('t', {
          approvalPeriod: ended,
          continuingEducation: [
            { id: 'p1', part: 'general', completedOn: '2025-05-01' },
          ],
          authorisations: [auth('B', '2031-12-31'), auth('A2', '2031-12-31')],
        }),
      ],
    )
    expect(cellsOf(f, 't', after).map((c) => [c.classCode, c.noRight])).toEqual(
      [
        ['A2', 'tlf_19_2'],
        ['B', 'tlf_21'],
      ],
    )
  })

  it('marks every class once the period has ended with no new one typed, as the board does', () => {
    const f = facts(
      ['B'],
      [
        member('t', {
          approvalPeriod: ended,
          continuingEducation: [
            { id: 'p1', part: 'general', completedOn: '2025-05-01' },
          ],
          authorisations: [auth('B', '2031-12-31')],
        }),
      ],
    )
    expect(cellsOf(f, 't', ended.endsOn).map((c) => c.noRight)).toEqual([
      undefined,
    ])
    expect(cellsOf(f, 't', after).map((c) => c.noRight)).toEqual(['tlf_21'])
    expect(readiness(f, after).classes[0]?.teacherCount).toBe(0)
  })

  it('marks B96 without an active BE, and not with one', () => {
    const without = facts(
      ['B96'],
      [member('t', { authorisations: [auth('B96')] })],
    )
    expect(cellsOf(without, 't').map((c) => c.noRight)).toEqual(['tlf_9_1'])
    const withBe = facts(
      ['B96'],
      [member('t', { authorisations: [auth('B96'), auth('BE')] })],
    )
    expect(cellsOf(withBe, 't').map((c) => c.noRight)).toEqual([
      undefined,
      undefined,
    ])
  })

  it('never marks an expired or waiting row', () => {
    const f = facts(
      ['B', 'B96'],
      [
        member('t', {
          approvalPeriod: ended,
          authorisations: [auth('B', '2026-06-01'), auth('B96', 'waiting')],
        }),
      ],
    )
    expect(cellsOf(f, 't', after).map((c) => c.noRight)).toEqual([
      undefined,
      undefined,
    ])
  })
})
