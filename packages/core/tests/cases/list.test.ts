import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import {
  type CaseListFilters,
  caseAgeDays,
  caseListCursor,
  caseListFiltersFor,
  caseListRow,
  caseListStages,
  defaultCaseListInvolving,
  type FollowUpListFilters,
  followUpCaseListFilters,
  followUpListController,
  followUpListFilters,
  followUpListPresets,
  isDefaultCaseList,
  type ListedCase,
  showsReporter,
} from '../../src/cases/list.ts'
import { deviationCategories } from '../../src/cases/types/deviation.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const reporterId = '0199a1b2-0000-7000-8000-00000000000b'
const affectedId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const ownerId = '0199a1b2-0000-7000-8000-00000000000e'

function member(
  memberId: string,
  role: MemberActor['role'],
  deputyAreas: MemberActor['deputyAreas'] = [],
): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas }
}

const leader = member(leaderId, 'faglig_leder')
const reporter = member(reporterId, 'teacher')
const affected = member(affectedId, 'teacher')
const owner = member(ownerId, 'teacher')
const deputy = member(deputyId, 'deputy_lead', ['mc'])

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'deviation',
    number: 7,
    title: 'Glemte speilkontroll',
    stage: 'new',
    step: 'reported',
    severity: 'high',
    dueOn: undefined,
    classLabel: 'Klasse B',
    area: undefined,
    audience: 'standard',
    category: 'near_miss',
    ownerMemberId: ownerId,
    ownerName: 'Olga Eier',
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    closedAt: undefined,
    createdAt: new Date('2026-09-30T08:00:00Z'),
    people: [
      { memberId: reporterId, role: 'reporter' },
      { memberId: affectedId, role: 'affected' },
    ],
    reporterName: 'Rita Melder',
    ...extra,
  }
}

describe('caseListFiltersFor (spec 0018, AC-14)', () => {
  const filters = caseListFiltersFor(deviationCategories)

  it('defaults to open cases, every level, class and category', () => {
    const parsed = filters.parse({})
    expect(parsed).toEqual({
      status: 'open',
      severity: [],
      classCode: undefined,
      category: undefined,
    })
    expect(isDefaultCaseList(parsed)).toBe(true)
  })

  it('takes one severity or a repeated list, in level order, without repeats', () => {
    expect(filters.parse({ severity: 'high' }).severity).toEqual(['high'])
    expect(
      filters.parse({ severity: ['critical', 'high', '_none', 'high'] })
        .severity,
    ).toEqual(['high', 'critical', '_none'])
  })

  it('falls back to the default on every unknown value, never an error', () => {
    const parsed = filters.parse({
      status: 'archived',
      severity: ['huge', 3],
      classCode: 'b; drop table',
      category: 'unknown',
    })
    expect(parsed).toEqual({
      status: 'open',
      severity: [],
      classCode: undefined,
      category: undefined,
    })
    expect(filters.parse({ status: 42, severity: { a: 1 } })).toMatchObject({
      status: 'open',
      severity: [],
    })
  })

  it('keeps the none sentinel, a class code shape and a known category', () => {
    expect(
      filters.parse({ classCode: '_none', category: '_none', status: 'all' }),
    ).toMatchObject({ classCode: '_none', category: '_none', status: 'all' })
    const parsed = filters.parse({ classCode: 'AM146', category: 'equipment' })
    expect(parsed).toMatchObject({ classCode: 'AM146', category: 'equipment' })
    expect(isDefaultCaseList(parsed)).toBe(false)
  })

  it('maps each status to the stages it keeps', () => {
    expect(caseListStages('open')).toEqual(['new', 'in_progress'])
    expect(caseListStages('closed')).toEqual(['closed'])
    expect(caseListStages('all')).toBeUndefined()
  })
})

describe('caseListCursor', () => {
  it('reads a page boundary, and anything malformed as page one', () => {
    expect(caseListCursor.parse(51)).toBe(51)
    for (const bad of ['51', -1, 0, 1.5, 2 ** 40, null, { n: 1 }]) {
      expect(caseListCursor.parse(bad)).toBeUndefined()
    }
  })
})

describe('caseAgeDays (AC-13)', () => {
  it('counts Europe/Oslo calendar days from the created date', () => {
    expect(caseAgeDays(new Date('2026-10-03T05:00:00Z'), now)).toBe(0)
    // 23:30 on 2 October in Oslo, so one day, though under 11 hours ago.
    expect(caseAgeDays(new Date('2026-10-02T21:30:00Z'), now)).toBe(1)
    expect(caseAgeDays(new Date('2026-09-30T08:00:00Z'), now)).toBe(3)
  })

  it('stays whole across the October clock change', () => {
    const after = new Date('2026-10-26T10:00:00Z')
    expect(caseAgeDays(new Date('2026-10-24T10:00:00Z'), after)).toBe(2)
  })
})

describe('showsReporter: "Meldt av" (AC-13, AC-16)', () => {
  it('shows the reporter to a leader, the owner and the reporter', () => {
    expect(showsReporter(leader, listed())).toBe(true)
    expect(showsReporter(owner, listed())).toBe(true)
    expect(showsReporter(reporter, listed())).toBe(true)
  })

  it('hides it from a teacher who is only affected', () => {
    expect(showsReporter(affected, listed())).toBe(false)
  })

  it('decides a deputy on the full target: their area, and not when restricted', () => {
    expect(showsReporter(deputy, listed({ area: 'mc' }))).toBe(true)
    expect(showsReporter(deputy, listed({ area: undefined }))).toBe(false)
    expect(
      showsReporter(deputy, listed({ area: 'mc', audience: 'restricted' })),
    ).toBe(false)
  })

  it('shows it to the system', () => {
    expect(showsReporter({ kind: 'system' }, listed())).toBe(true)
  })
})

describe('caseListRow (AC-13)', () => {
  it('gives every column, with the age for an open case', () => {
    expect(caseListRow(leader, listed(), now)).toEqual({
      reference: 'AVV-7',
      type: 'deviation',
      createdOn: '2026-09-30',
      category: 'near_miss',
      classLabel: 'Klasse B',
      title: 'Glemte speilkontroll',
      severity: 'high',
      stage: 'new',
      step: 'reported',
      ownerName: 'Olga Eier',
      dueOn: undefined,
      overdue: false,
      ageDays: 3,
      reporter: { name: 'Rita Melder' },
    })
  })

  it('marks an open case past its due date in Oslo, never a closed one (spec 0019, AC-12)', () => {
    expect(
      caseListRow(leader, listed({ dueOn: '2026-10-02' }), now),
    ).toMatchObject({ dueOn: '2026-10-02', overdue: true })
    expect(
      caseListRow(leader, listed({ dueOn: '2026-10-03' }), now).overdue,
    ).toBe(false)
    expect(
      caseListRow(
        leader,
        listed({ dueOn: '2026-10-02', stage: 'closed', step: 'closed' }),
        now,
      ).overdue,
    ).toBe(false)
  })

  it('reads the created date in Europe/Oslo', () => {
    const late = listed({ createdAt: new Date('2026-09-30T22:30:00Z') })
    expect(caseListRow(leader, late, now).createdOn).toBe('2026-10-01')
  })

  it('has no age for a closed or cancelled case', () => {
    for (const stage of ['closed', 'cancelled'] as const) {
      expect(
        caseListRow(leader, listed({ stage, step: stage }), now).ageDays,
      ).toBeUndefined()
    }
  })

  it('leaves out who reported, name and all, where the viewer may not see it', () => {
    const row = caseListRow(affected, listed(), now)
    expect(row.reporter).toBeUndefined()
    expect(JSON.stringify(row)).not.toContain('Rita')
  })

  it('keeps an anonymised reporter or owner as no name, for "Navn fjernet"', () => {
    const row = caseListRow(
      leader,
      listed({ reporterName: undefined, ownerName: undefined }),
      now,
    )
    expect(row.reporter).toEqual({ name: undefined })
    expect(row.ownerName).toBeUndefined()
  })
})

describe('the follow up list filters (spec 0019, AC-12)', () => {
  it('defaults "Gjelder" to every case for leaders and to the viewer’s own for everyone else', () => {
    expect(defaultCaseListInvolving('faglig_leder')).toBe('alle')
    expect(defaultCaseListInvolving('deputy_lead')).toBe('alle')
    expect(defaultCaseListInvolving('teacher')).toBe('meg')
    expect(defaultCaseListInvolving('office')).toBe('meg')
  })

  it('reads every filter it knows', () => {
    expect(
      followUpListFilters.parse({
        status: 'for_control',
        involving: 'meg',
        owner: ownerId,
        controller: 'meg',
        due: 'week',
        category: 'equipment',
      }),
    ).toEqual({
      status: 'for_control',
      involving: 'meg',
      owner: ownerId,
      controller: 'meg',
      due: 'week',
      category: 'equipment',
    })
    expect(
      followUpListFilters.parse({ owner: 'meg', category: '_none' }),
    ).toMatchObject({ owner: 'meg', category: '_none' })
  })

  it('falls back to each default on a value it does not know, never an error', () => {
    expect(followUpListFilters.parse({})).toEqual(plainFollowUps)
    expect(
      followUpListFilters.parse({
        status: 'nope',
        involving: 'deg',
        owner: 'not-a-member',
        controller: 'deg',
        due: 'yesterday',
        // A deviation's category is no follow up's.
        category: 'near_miss',
      }),
    ).toEqual(plainFollowUps)
    expect(
      followUpListFilters.parse({ status: ['open', 'closed'], due: 7 }),
    ).toEqual(plainFollowUps)
  })

  it('maps "Til kontroll" to its step inside the in progress stage', () => {
    expect(mapped({ status: 'for_control' })).toMatchObject({
      status: 'in_progress',
      step: 'for_control',
    })
    expect(mapped({ status: 'in_progress' })).toMatchObject({
      status: 'in_progress',
      step: undefined,
    })
  })

  it('reads "meg" as the viewer, so the URL never holds their id', () => {
    expect(
      mapped({ status: 'for_control', owner: 'meg', controller: 'meg' }),
    ).toMatchObject({
      ownerMemberId: leaderId,
      controllerMemberId: leaderId,
    })
    expect(mapped({ owner: ownerId })).toMatchObject({
      ownerMemberId: ownerId,
      controllerMemberId: undefined,
    })
  })

  it('drops `kontroll=meg` once the status is not "Til kontroll", since no filter shows it', () => {
    for (const status of ['open', 'in_progress', 'closed', 'all'] as const) {
      expect(
        mapped({ status, controller: 'meg' }).controllerMemberId,
      ).toBeUndefined()
    }
    expect(
      followUpListController({ status: 'for_control', controller: 'meg' }),
    ).toBe('meg')
    expect(
      followUpListController({ status: 'all', controller: 'meg' }),
    ).toBeUndefined()
  })

  it('takes the viewer’s own "Gjelder" when none is given', () => {
    expect(mapped({}, teacherViewer).involvingMemberId).toBe(leaderId)
    expect(mapped({}).involvingMemberId).toBeUndefined()
    expect(
      mapped({ involving: 'alle' }, teacherViewer).involvingMemberId,
    ).toBeUndefined()
    expect(mapped({ involving: 'meg' }).involvingMemberId).toBe(leaderId)
  })

  it('puts "Frist" as a window around the today it is given: before it, or it through 7 days on', () => {
    expect(mapped({ due: 'overdue' }).due).toEqual({ before: '2026-10-30' })
    // Across a month's end and the end of summer time alike.
    expect(mapped({ due: 'week' }).due).toEqual({
      from: '2026-10-30',
      through: '2026-11-06',
    })
    expect(mapped({ due: 'all' }).due).toBeUndefined()
  })

  it('narrows by category but never by severity or class, which this list does not filter', () => {
    expect(mapped({ category: 'other' })).toMatchObject({
      severity: [],
      classCode: undefined,
      category: 'other',
    })
  })
})

describe('the follow up list presets (spec 0019, AC-12)', () => {
  it('gives a leader "Forfalt", "Mine" and every follow up in control', () => {
    expect(followUpListPresets('faglig_leder')).toEqual([
      { key: 'overdue', filters: { ...plainFollowUps, due: 'overdue' } },
      { key: 'mine', filters: { ...plainFollowUps, owner: 'meg' } },
      {
        key: 'control',
        filters: { ...plainFollowUps, status: 'for_control' },
      },
    ])
    expect(followUpListPresets('deputy_lead')).toEqual(
      followUpListPresets('faglig_leder'),
    )
  })

  it('gives everyone else "Til kontroll" for the follow ups they control', () => {
    for (const role of ['teacher', 'office'] as const) {
      expect(followUpListPresets(role)[2]).toEqual({
        key: 'control',
        filters: {
          ...plainFollowUps,
          status: 'for_control',
          controller: 'meg',
        },
      })
    }
  })

  it('makes each preset a set of filters the URL schema reads back unchanged', () => {
    for (const preset of followUpListPresets('teacher')) {
      expect(followUpListFilters.parse(preset.filters)).toEqual(preset.filters)
    }
  })
})

const plainFollowUps: FollowUpListFilters = {
  status: 'open',
  involving: undefined,
  owner: undefined,
  controller: undefined,
  due: 'all',
  category: undefined,
}

const leaderViewer = { memberId: leaderId, role: 'faglig_leder' } as const
const teacherViewer = { memberId: leaderId, role: 'teacher' } as const

// Friday 30 October 2026, a day the edge passed in.
function mapped(
  filters: Partial<FollowUpListFilters>,
  viewer: typeof leaderViewer | typeof teacherViewer = leaderViewer,
): CaseListFilters {
  return followUpCaseListFilters(
    { ...plainFollowUps, ...filters },
    viewer,
    '2026-10-30',
  )
}
