import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import type { CaseTypeDefinition } from '../../src/cases/define.ts'
import type { ListedCase } from '../../src/cases/list.ts'
import {
  meetingCaseListFilters,
  meetingListCursor,
  meetingListFilters,
  meetingListRow,
  meetingListStatus,
  meetingListStepsOf,
  meetingParticipantIds,
  meetingReadCountNumbers,
} from '../../src/cases/meeting-list.ts'
import { registerCaseTypes } from '../../src/cases/registry.ts'
import { deviation } from '../../src/cases/types/deviation.ts'
import { followUp } from '../../src/cases/types/follow-up.ts'
import { meeting } from '../../src/cases/types/meeting.ts'

const organiserId = '0199a1b2-0000-7000-8000-00000000000a'
const firstId = '0199a1b2-0000-7000-8000-00000000000b'
const secondId = '0199a1b2-0000-7000-8000-00000000000c'
const thirdId = '0199a1b2-0000-7000-8000-00000000000d'
const outsiderId = '0199a1b2-0000-7000-8000-00000000000e'

function member(memberId: string, role: MemberActor['role']): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

const today = '2026-10-17'

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'meeting',
    number: 3,
    title: 'Veiledning 20.10.2026',
    stage: 'new',
    step: 'planned',
    severity: undefined,
    dueOn: '2026-10-20',
    classLabel: undefined,
    area: undefined,
    audience: 'standard',
    category: 'guidance',
    ownerMemberId: organiserId,
    ownerName: 'Olga Leder',
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    closedAt: undefined,
    createdAt: new Date('2026-10-01T08:00:00Z'),
    people: [
      { memberId: organiserId, role: 'reporter' },
      { memberId: firstId, role: 'participant' },
    ],
    reporterName: 'Olga Leder',
    ...extra,
  }
}

const names = new Map<string, string | undefined>([
  [firstId, 'Per Lærer'],
  [secondId, 'Kari Lærer'],
  [thirdId, undefined],
])

describe('meetingListRow (spec 0020, AC-14)', () => {
  it('gives the MØT reference, the date, the time from the plan, the kind and the step', () => {
    expect(
      meetingListRow(
        member(firstId, 'teacher'),
        { listed: listed(), startsAt: '09:30', names },
        today,
      ),
    ).toEqual({
      reference: 'MØT-3',
      dueOn: '2026-10-20',
      startsAt: '09:30',
      category: 'guidance',
      title: 'Veiledning 20.10.2026',
      stage: 'new',
      step: 'planned',
      participants: { names: ['Per Lærer'], more: 0 },
      minutesMissing: false,
    })
  })

  it('shows the first two participants, then the count of the rest, an anonymised one without a name', () => {
    const row = meetingListRow(
      member(organiserId, 'faglig_leder'),
      {
        listed: listed({
          people: [
            { memberId: organiserId, role: 'reporter' },
            { memberId: thirdId, role: 'participant' },
            { memberId: firstId, role: 'participant' },
            { memberId: secondId, role: 'participant' },
          ],
        }),
        startsAt: undefined,
        names,
      },
      today,
    )
    expect(row.participants).toEqual({
      names: [undefined, 'Per Lærer'],
      more: 1,
    })
    expect(row.startsAt).toBeUndefined()
  })

  it('marks "Referat mangler" on an open meeting dated before today only', () => {
    const row = (extra: Partial<ListedCase>) =>
      meetingListRow(
        member(organiserId, 'faglig_leder'),
        { listed: listed(extra), startsAt: undefined, names },
        today,
      ).minutesMissing
    expect(row({ dueOn: '2026-10-16' })).toBe(true)
    expect(
      row({ dueOn: '2026-10-16', stage: 'in_progress', step: 'held' }),
    ).toBe(true)
    expect(row({ dueOn: today })).toBe(false)
    expect(row({ dueOn: '2026-10-16', stage: 'closed', step: 'closed' })).toBe(
      false,
    )
    expect(
      row({ dueOn: '2026-10-16', stage: 'cancelled', step: 'cancelled' }),
    ).toBe(false)
  })

  it('leaves out the participants for a viewer outside the people readers', () => {
    const closed = registerCaseTypes([
      deviation,
      followUp,
      {
        ...(meeting as CaseTypeDefinition),
        peopleReaders: ['leader', 'owner'],
      },
    ])
    const row = meetingListRow(
      member(outsiderId, 'teacher'),
      { listed: listed(), startsAt: undefined, names },
      today,
      closed,
    )
    expect(row.participants).toBeUndefined()
  })
})

describe('meetingParticipantIds', () => {
  it('lists each participant of a page once, never the organiser', () => {
    expect(
      meetingParticipantIds([
        listed(),
        listed({
          number: 4,
          people: [
            { memberId: organiserId, role: 'reporter' },
            { memberId: firstId, role: 'participant' },
            { memberId: secondId, role: 'participant' },
          ],
        }),
      ]),
    ).toEqual([firstId, secondId])
  })
})

describe('meetingListCursor', () => {
  it('reads a date and a number, and treats anything else as page one', () => {
    expect(meetingListCursor.parse({ dueOn: '2026-10-20', number: 3 })).toEqual(
      { dueOn: '2026-10-20', number: 3 },
    )
    expect(meetingListCursor.parse(undefined)).toBeUndefined()
    expect(
      meetingListCursor.parse({ dueOn: '20.10.2026', number: 3 }),
    ).toBeUndefined()
    expect(
      meetingListCursor.parse({ dueOn: '2026-10-20', number: 0 }),
    ).toBeUndefined()
  })
})

describe('"Lest av" on a row (spec 0020, AC-14)', () => {
  const closed = { stage: 'closed', step: 'closed' } as const

  it('gives the receipt count of a closed meeting', () => {
    const row = meetingListRow(
      member(firstId, 'teacher'),
      {
        listed: listed(closed),
        startsAt: '09:30',
        names,
        reads: { read: 1, participants: 2 },
      },
      today,
    )
    expect(row.readBy).toEqual({ read: 1, participants: 2 })
  })

  it('reads a closed meeting with no count yet as none read of its participants', () => {
    const row = meetingListRow(
      member(firstId, 'teacher'),
      { listed: listed(closed), startsAt: undefined, names },
      today,
    )
    expect(row.readBy).toEqual({ read: 0, participants: 1 })
  })

  it('has no count on an open or a cancelled meeting', () => {
    for (const extra of [
      {},
      { stage: 'in_progress', step: 'held' },
      { stage: 'cancelled', step: 'cancelled' },
    ] as const) {
      expect(
        meetingListRow(
          member(organiserId, 'faglig_leder'),
          {
            listed: listed(extra),
            startsAt: undefined,
            names,
            reads: { read: 1, participants: 1 },
          },
          today,
        ).readBy,
      ).toBeUndefined()
    }
  })

  it('leaves out the count for a viewer outside the people readers', () => {
    const narrow = registerCaseTypes([
      deviation,
      followUp,
      {
        ...(meeting as CaseTypeDefinition),
        peopleReaders: ['leader', 'owner'],
      },
    ])
    expect(
      meetingListRow(
        member(outsiderId, 'teacher'),
        {
          listed: listed(closed),
          startsAt: undefined,
          names,
          reads: { read: 1, participants: 1 },
        },
        today,
        narrow,
      ).readBy,
    ).toBeUndefined()
  })
})

describe('meetingReadCountNumbers', () => {
  it('names only the closed meetings of a page', () => {
    expect(
      meetingReadCountNumbers([
        listed({ number: 1 }),
        listed({ number: 2, stage: 'closed', step: 'closed' }),
        listed({ number: 3, stage: 'cancelled', step: 'cancelled' }),
      ]),
    ).toEqual([2])
  })
})

describe('meetingListFilters (spec 0020, AC-14)', () => {
  it('falls back to "Kommende" and to no filter on a value it does not know', () => {
    expect(meetingListFilters.parse({})).toEqual({ tab: 'kommende' })
    expect(
      meetingListFilters.parse({
        tab: 'gamle',
        status: 'reported',
        participant: 'deg',
        category: 'near_miss',
      }),
    ).toEqual({
      tab: 'kommende',
      status: undefined,
      participant: undefined,
      category: undefined,
    })
    expect(
      meetingListFilters.parse({
        tab: 'tidligere',
        status: 'closed',
        participant: 'meg',
        category: 'all_staff',
      }),
    ).toEqual({
      tab: 'tidligere',
      status: 'closed',
      participant: 'meg',
      category: 'all_staff',
    })
    expect(meetingListFilters.parse({ participant: firstId }).participant).toBe(
      firstId,
    )
  })

  it('keeps a status only within its own tab', () => {
    expect(meetingListStatus({ tab: 'kommende', status: 'held' })).toBe('held')
    expect(
      meetingListStatus({ tab: 'kommende', status: 'closed' }),
    ).toBeUndefined()
    expect(meetingListStatus({ tab: 'tidligere', status: 'cancelled' })).toBe(
      'cancelled',
    )
    expect(
      meetingListStatus({ tab: 'tidligere', status: 'planned' }),
    ).toBeUndefined()
    expect(meetingListStepsOf('kommende')).toEqual(['planned', 'held'])
    expect(meetingListStepsOf('tidligere')).toEqual(['closed', 'cancelled'])
  })
})

describe('meetingCaseListFilters', () => {
  const viewer = { memberId: organiserId }

  it('runs "Kommende" on the open stages, the earliest first', () => {
    expect(meetingCaseListFilters({ tab: 'kommende' }, viewer)).toEqual({
      filters: {
        status: 'all',
        stages: ['new', 'in_progress'],
        step: undefined,
        severity: [],
        category: undefined,
        attendingMemberId: undefined,
      },
      direction: 'asc',
    })
  })

  it('runs "Tidligere" on closed and cancelled, the latest first, with its status as the step', () => {
    expect(
      meetingCaseListFilters(
        { tab: 'tidligere', status: 'cancelled', category: 'guidance' },
        viewer,
      ),
    ).toEqual({
      filters: {
        status: 'all',
        stages: ['closed', 'cancelled'],
        step: 'cancelled',
        severity: [],
        category: 'guidance',
        attendingMemberId: undefined,
      },
      direction: 'desc',
    })
  })

  it('reads "Meg" as the viewer and a member id as that member, and drops a status of the other tab', () => {
    const me = meetingCaseListFilters(
      { tab: 'kommende', participant: 'meg', status: 'closed' },
      viewer,
    )
    expect(me.filters.attendingMemberId).toBe(organiserId)
    expect(me.filters.step).toBeUndefined()
    expect(
      meetingCaseListFilters({ tab: 'kommende', participant: firstId }, viewer)
        .filters.attendingMemberId,
    ).toBe(firstId)
  })
})
