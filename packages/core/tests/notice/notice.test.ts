import { describe, expect, it } from 'vitest'
import {
  digest,
  lineStatus,
  linesKey,
  type NoticeEntry,
  type NoticeFacts,
  type NoticeLast,
  type NoticeLine,
  type NoticeMember,
  noticeLines,
  noticeState,
  noticeStateSchema,
  parseNoticeState,
  pendingLines,
} from '../../src/notice/index.ts'

// Ids are uuids because the stored state checks them.
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const leader = id(1)
const anna = id(2)
const bo = id(3)

const startAt = new Date('2026-09-01T08:00:00Z')
const lastAt = new Date('2026-10-01T08:00:00Z')
const today = '2026-10-20'

function member(
  memberId: string,
  extra: Partial<NoticeMember> = {},
): NoticeMember {
  return {
    id: memberId,
    role: 'teacher',
    status: 'active',
    createdAt: new Date('2026-08-01T08:00:00Z'),
    employmentStatus: 'active',
    employedFrom: undefined,
    employedTo: undefined,
    deactivatedAt: undefined,
    ...extra,
  }
}

const place = { street: 'Storgata 1', postcode: '0155', city: 'Oslo' }

function facts(extra: Partial<NoticeFacts> = {}): NoticeFacts {
  return {
    legalName: 'Nord Trafikkskole AS',
    orgNumber: '123456785',
    placeOfBusiness: place,
    classPeriods: [
      { code: 'B', removedOn: undefined },
      { code: 'BE', removedOn: undefined },
    ],
    areaAssignments: [],
    members: [member(leader, { role: 'faglig_leder' }), member(anna)],
    memberEvents: [],
    schoolEvents: [],
    ...extra,
  }
}

// The state as it was on the last letter: today's base facts.
const base = noticeState(facts())
const last: NoticeLast = { state: base, at: lastAt }
const start: NoticeLast = { state: base, at: startAt }

function lines(f: NoticeFacts, entries: readonly NoticeEntry[] = []) {
  return noticeLines({ last, start, facts: f, entries, today })
}

describe('noticeState (AC-4)', () => {
  it('holds the school, the classes, the leader, the areas and the staff', () => {
    expect(base).toEqual({
      v: 1,
      legalName: 'Nord Trafikkskole AS',
      orgNumber: '123456785',
      placeOfBusiness: place,
      classes: ['B', 'BE'],
      leaderMemberId: leader,
      areaHolders: { mc: undefined, am146: undefined, tractor: undefined },
      staff: [leader, anna].sort(),
    })
    expect(parseNoticeState(JSON.parse(JSON.stringify(base)))).toEqual(
      noticeStateSchema.parse(base),
    )
  })

  it('counts invited and no_login teachers, not office staff or leavers', () => {
    const state = noticeState(
      facts({
        members: [
          member(id(10), { status: 'invited' }),
          member(id(11), { status: 'no_login' }),
          member(id(12), { role: 'office' }),
          member(id(13), {
            employmentStatus: 'left',
            employedTo: '2026-09-01',
          }),
          member(id(14), { status: 'deactivated' }),
        ],
      }),
    )
    expect(state.staff).toEqual([id(10), id(11)])
  })

  it('refuses a state of an unknown version', () => {
    expect(() => parseNoticeState({ ...base, v: 2 })).toThrow()
  })
})

describe('noticeLines (AC-5)', () => {
  it('gives nothing when nothing changed', () => {
    expect(lines(facts())).toEqual([])
  })

  it('dates a name change by the oldest event after the last letter', () => {
    const [line] = lines(
      facts({
        legalName: 'Sør Trafikkskole AS',
        schoolEvents: [
          { kind: 'legal_name_changed', at: new Date('2026-10-02T09:00:00Z') },
          { kind: 'legal_name_changed', at: new Date('2026-10-12T09:00:00Z') },
        ],
      }),
    )
    expect(line).toMatchObject({
      kind: 'legal_name_changed',
      date: '2026-10-02',
      from: 'Nord Trafikkskole AS',
      to: 'Sør Trafikkskole AS',
    })
  })

  it('falls back to the last letter’s day, never today', () => {
    const [line] = lines(facts({ orgNumber: '987654321' }))
    expect(line).toMatchObject({
      kind: 'org_number_changed',
      date: '2026-10-01',
    })
  })

  it('gives no line when a value was empty on the last letter', () => {
    const empty: NoticeLast = {
      state: { ...base, legalName: undefined, placeOfBusiness: undefined },
      at: lastAt,
    }
    expect(
      noticeLines({ last: empty, start, facts: facts(), entries: [], today }),
    ).toEqual([])
  })

  it('reports a place of business cleared', () => {
    const [line] = lines(facts({ placeOfBusiness: undefined }))
    expect(line).toMatchObject({
      kind: 'place_of_business_changed',
      from: place,
      to: undefined,
    })
  })

  it('reports a dropped class by its earliest removal after the letter', () => {
    const [line] = lines(
      facts({
        classPeriods: [
          { code: 'B', removedOn: undefined },
          { code: 'BE', removedOn: '2026-10-05' },
        ],
      }),
    )
    expect(line).toMatchObject({
      kind: 'class_removed',
      classCode: 'BE',
      date: '2026-10-05',
    })
  })

  it('ignores a class removed and offered again, and an added class', () => {
    expect(
      lines(
        facts({
          classPeriods: [
            { code: 'B', removedOn: undefined },
            { code: 'BE', removedOn: '2026-10-05' },
            { code: 'BE', removedOn: undefined },
            { code: 'A', removedOn: undefined },
          ],
        }),
      ),
    ).toEqual([])
  })

  it('reports a new leader, dated by the accept', () => {
    const newLeader = id(20)
    const result = lines(
      facts({
        members: [
          member(leader, {
            status: 'deactivated',
            deactivatedAt: new Date('2026-10-04T10:00:00Z'),
          }),
          member(anna),
          member(newLeader, { role: 'faglig_leder' }),
        ],
        memberEvents: [
          {
            memberId: leader,
            kind: 'member_deactivated',
            toRole: undefined,
            at: new Date('2026-10-04T10:00:00Z'),
          },
        ],
      }),
    )
    expect(result.find((l) => l.kind === 'leader_changed')).toMatchObject({
      memberId: newLeader,
      date: '2026-10-04',
    })
  })

  it('never reports "no leader"', () => {
    const result = lines(
      facts({ members: [member(leader, { role: 'teacher' }), member(anna)] }),
    )
    expect(result.some((l) => l.kind === 'leader_changed')).toBe(false)
  })

  it('reports a medansvarlig swap as one line for the area', () => {
    const was: NoticeLast = {
      state: { ...base, areaHolders: { ...base.areaHolders, mc: anna } },
      at: lastAt,
    }
    const result = noticeLines({
      last: was,
      start,
      facts: facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna),
          member(bo),
        ],
        areaAssignments: [
          {
            area: 'mc',
            memberId: anna,
            assignedOn: '2026-01-01',
            endedOn: '2026-10-07',
          },
          {
            area: 'mc',
            memberId: bo,
            assignedOn: '2026-10-08',
            endedOn: undefined,
          },
        ],
      }),
      entries: [],
      today,
    })
    const areaLines = result.filter((l) => l.kind === 'deputy_area_changed')
    expect(areaLines).toEqual([
      expect.objectContaining({ area: 'mc', memberId: bo, date: '2026-10-08' }),
    ])
  })

  it('reports an area left empty, dated by the end', () => {
    const was: NoticeLast = {
      state: { ...base, areaHolders: { ...base.areaHolders, mc: anna } },
      at: lastAt,
    }
    const [line] = noticeLines({
      last: was,
      start,
      facts: facts({
        areaAssignments: [
          {
            area: 'mc',
            memberId: anna,
            assignedOn: '2026-01-01',
            endedOn: '2026-10-07',
          },
        ],
      }),
      entries: [],
      today,
    })
    expect(line).toMatchObject({
      kind: 'deputy_area_changed',
      memberId: undefined,
      date: '2026-10-07',
    })
  })

  it('reports a new teacher by employed_from, else the day added', () => {
    const result = lines(
      facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna),
          member(bo, {
            createdAt: new Date('2026-10-10T08:00:00Z'),
            employedFrom: '2026-10-15',
          }),
          member(id(30), { createdAt: new Date('2026-10-11T08:00:00Z') }),
        ],
      }),
    )
    expect(result.map((l) => [l.kind, l.date])).toEqual([
      ['staff_started', '2026-10-11'],
      ['staff_started', '2026-10-15'],
    ])
  })

  it('leaves out a teacher typed in late who started before the start', () => {
    const result = lines(
      facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna),
          member(bo, {
            createdAt: new Date('2026-10-10T08:00:00Z'),
            employedFrom: '2019-08-01',
          }),
        ],
      }),
    )
    expect(result).toEqual([])
  })

  it('dates a returning teacher by the return, not the old employed_from', () => {
    const was: NoticeLast = {
      state: { ...base, staff: [leader] },
      at: lastAt,
    }
    const [line] = noticeLines({
      last: was,
      start,
      facts: facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna, { employedFrom: '2015-01-01' }),
        ],
        memberEvents: [
          {
            memberId: anna,
            kind: 'member_reactivated',
            toRole: undefined,
            at: new Date('2026-10-09T08:00:00Z'),
          },
        ],
      }),
      entries: [],
      today,
    })
    expect(line).toMatchObject({
      kind: 'staff_started',
      memberId: anna,
      date: '2026-10-09',
    })
  })

  it('reports a teacher who left, by employed_to, else deactivation, else the role change', () => {
    const was: NoticeLast = {
      state: { ...base, staff: [leader, anna, bo, id(40)].sort() },
      at: lastAt,
    }
    const result = noticeLines({
      last: was,
      start,
      facts: facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna, { employmentStatus: 'left', employedTo: '2026-10-03' }),
          member(bo, {
            status: 'deactivated',
            deactivatedAt: new Date('2026-10-06T10:00:00Z'),
          }),
          member(id(40), { role: 'office' }),
        ],
        memberEvents: [
          {
            memberId: id(40),
            kind: 'role_changed',
            toRole: 'office',
            at: new Date('2026-10-08T10:00:00Z'),
          },
        ],
      }),
      entries: [],
      today,
    })
    expect(result.map((l) => [l.kind, l.date])).toEqual([
      ['staff_left', '2026-10-03'],
      ['staff_left', '2026-10-06'],
      ['staff_left', '2026-10-08'],
    ])
  })

  it('reports someone who joined and left between two letters', () => {
    const result = lines(
      facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna),
          member(bo, {
            createdAt: new Date('2026-10-02T08:00:00Z'),
            status: 'deactivated',
            deactivatedAt: new Date('2026-10-12T08:00:00Z'),
            employedFrom: '2026-10-03',
          }),
        ],
      }),
    )
    expect(result.map((l) => [l.kind, l.date])).toEqual([
      ['staff_started', '2026-10-03'],
      ['staff_left', '2026-10-12'],
    ])
  })

  it('gives nothing for an invite withdrawn and deactivated', () => {
    expect(
      lines(
        facts({
          members: [
            member(leader, { role: 'faglig_leder' }),
            member(anna),
            member(bo, {
              createdAt: new Date('2026-10-02T08:00:00Z'),
              status: 'deactivated',
              deactivatedAt: new Date('2026-10-03T08:00:00Z'),
            }),
          ],
        }),
      ),
    ).toEqual([])
  })

  it('flags a start line for an invite only withdrawn', () => {
    const [line] = lines(
      facts({
        members: [
          member(leader, { role: 'faglig_leder' }),
          member(anna),
          member(bo, {
            createdAt: new Date('2026-10-02T08:00:00Z'),
            status: 'no_login',
          }),
        ],
        memberEvents: [
          {
            memberId: bo,
            kind: 'invite_withdrawn',
            toRole: undefined,
            at: new Date('2026-10-03T08:00:00Z'),
          },
        ],
      }),
    )
    expect(line).toMatchObject({ kind: 'staff_started', withdrawnInvite: true })
  })

  it('makes a manual entry a line', () => {
    const entry: NoticeEntry = {
      kind: 'manual',
      id: id(50),
      topic: 'owner_changed',
      happenedOn: '2026-10-14',
      text: 'Ny eier',
    }
    expect(lines(facts(), [entry])).toEqual([
      expect.objectContaining({
        kind: 'manual',
        entryId: id(50),
        date: '2026-10-14',
      }),
    ])
  })

  it('keys a line by kind, subject and a digest of the new value', () => {
    const [line] = lines(facts({ orgNumber: '987654321' }))
    expect(line?.key).toBe(
      `org_number_changed|school|${digest(JSON.stringify('987654321'))}`,
    )
    expect(digest('a')).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe('pendingLines and linesKey (AC-8, AC-10)', () => {
  const [line] = lines(facts({ orgNumber: '987654321' })) as [NoticeLine]
  const dismissal: NoticeEntry = {
    kind: 'dismissal',
    id: id(60),
    lineKey: line.key,
    line,
    reason: 'Feil',
  }

  it('takes dismissed lines out and says whether a dismissal still matches', () => {
    const result = pendingLines([line], [dismissal])
    expect(result.pending).toEqual([])
    expect(result.dismissed[0]?.matches).toBe(true)
    expect(pendingLines([], [dismissal]).dismissed[0]?.matches).toBe(false)
  })

  it('changes when a line’s date changes', () => {
    const moved = { ...line, date: '2026-10-02' }
    expect(linesKey([line], [])).not.toBe(linesKey([moved], []))
    expect(linesKey([line], [dismissal])).not.toBe(linesKey([line], []))
  })
})

describe('lineStatus (AC-6)', () => {
  const straks = {
    kind: 'class_removed',
    key: 'k',
    date: '2026-10-20',
    classCode: 'B',
  } as const
  const staff = {
    kind: 'staff_started',
    key: 'k',
    date: '2026-10-01',
    memberId: anna,
    withdrawnInvite: false,
  } as const

  it('makes a straks line due on its day and late the day after', () => {
    expect(lineStatus(straks, '2026-10-19')).toEqual({
      state: 'upcoming',
      due: '2026-10-20',
    })
    expect(lineStatus(straks, '2026-10-20')).toEqual({
      state: 'today',
      due: '2026-10-20',
    })
    expect(lineStatus(straks, '2026-10-21')).toEqual({
      state: 'overdue',
      due: '2026-10-20',
    })
  })

  it('gives staff two weeks', () => {
    expect(lineStatus(staff, '2026-10-15')).toEqual({
      state: 'upcoming',
      due: '2026-10-15',
    })
    expect(lineStatus(staff, '2026-10-16').state).toBe('overdue')
  })

  it('never makes opening hours late', () => {
    expect(
      lineStatus(
        {
          kind: 'manual',
          key: 'k',
          date: '2020-01-01',
          entryId: id(70),
          topic: 'opening_hours_changed',
          text: 'Nye tider',
        },
        today,
      ),
    ).toEqual({ state: 'no_deadline' })
  })
})
