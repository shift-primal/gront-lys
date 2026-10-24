import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import type { ListedCase } from '../../src/cases/list.ts'
import {
  leadsTeaList,
  teaCaseListFilters,
  teaListApplied,
  teaListFilters,
  teaListHasLeaderFilter,
  teaListRow,
  teaListSectionKeys,
  teaListTeacherIds,
} from '../../src/cases/tea-list.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const deputyId = '0199a1b2-0000-7000-8000-00000000000b'
const reporterId = '0199a1b2-0000-7000-8000-00000000000c'
const affectedId = '0199a1b2-0000-7000-8000-00000000000d'
const teacherId = '0199a1b2-0000-7000-8000-00000000000e'

function member(
  memberId: string,
  role: MemberActor['role'],
  deputyAreas: MemberActor['deputyAreas'] = [],
): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas }
}

const leader = member(leaderId, 'faglig_leder')
const deputy = member(deputyId, 'deputy_lead', ['mc'])
const reporter = member(reporterId, 'teacher')
const affected = member(affectedId, 'teacher')

// Saturday 17 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-17T10:00:00Z')

function listed(extra: Partial<ListedCase> = {}): ListedCase {
  return {
    type: 'tea_deviation',
    number: 4,
    title: 'Ikke meldt inn, B, 12.10.2026',
    stage: 'new',
    step: 'reported',
    severity: undefined,
    classLabel: 'Klasse B',
    area: 'mc',
    audience: 'standard',
    category: 'wrong_date',
    ownerMemberId: leaderId,
    ownerName: 'Liv Leder',
    dueOn: '2026-10-16',
    id: '0199a1b2-0000-7000-8000-0000000000c1',
    closedAt: undefined,
    createdAt: new Date('2026-10-13T08:00:00Z'),
    people: [
      { memberId: reporterId, role: 'reporter' },
      { memberId: affectedId, role: 'affected' },
    ],
    reporterName: 'Rita Melder',
    sectionValues: {
      report: {
        studentReference: '40213',
        teacherMemberId: teacherId,
        foundOn: '2026-10-13',
        reportTiming: 'late',
        registrationType: 'ordinary',
      },
    },
    ...extra,
  }
}

const names = new Map<string, string | undefined>([[teacherId, 'Tor Lærer']])

describe('teaListFilters (spec 0021, AC-10)', () => {
  it('falls back to the default on a value it does not know, never an error', () => {
    expect(
      teaListFilters.parse({
        status: 'nonsense',
        category: 'not_a_type',
        teacher: 'not-an-id',
        foundFrom: '17.10.2026',
        foundThrough: '2026-13-40',
      }),
    ).toEqual({ status: 'open' })
    expect(
      teaListFilters.parse({
        status: 'closed',
        category: 'not_registered',
        teacher: teacherId,
        foundFrom: '2026-10-01',
        foundThrough: '2026-10-17',
      }),
    ).toEqual({
      status: 'closed',
      category: 'not_registered',
      teacher: teacherId,
      foundFrom: '2026-10-01',
      foundThrough: '2026-10-17',
    })
  })

  it('names the report and correction keys the list reads, and never the free text', () => {
    expect(teaListSectionKeys).toEqual({
      report: [
        'studentReference',
        'teacherMemberId',
        'foundOn',
        'reportTiming',
        'registrationType',
      ],
      correction: ['correctionTiming'],
    })
  })
})

describe('teaListApplied (AC-10: the leader filters for leaders only)', () => {
  const all = {
    status: 'all',
    category: 'duplicate',
    teacher: teacherId,
    foundFrom: '2026-10-01',
    foundThrough: '2026-10-17',
  } as const
  const offers = (id: string) => id === teacherId

  it('drops "Lærer" and "Oppdaget" for a teacher and the office, so their result is the unfiltered one', () => {
    for (const role of ['teacher', 'office'] as const) {
      expect(leadsTeaList(role)).toBe(false)
      expect(teaListApplied(all, { role }, offers)).toEqual({
        status: 'all',
        category: 'duplicate',
      })
    }
  })

  it('keeps them for the faglig leder and a deputy, but a teacher the list does not offer reads as every teacher', () => {
    for (const role of ['faglig_leder', 'deputy_lead'] as const) {
      expect(leadsTeaList(role)).toBe(true)
      expect(teaListApplied(all, { role }, offers)).toEqual(all)
      expect(teaListApplied(all, { role }, () => false)).toEqual({
        ...all,
        teacher: undefined,
      })
    }
  })
})

describe('teaCaseListFilters (AC-10)', () => {
  it('runs the status and the error type on the spine, with no section match without a leader filter', () => {
    const filters = { status: 'open', category: 'wrong_date' } as const
    expect(teaListHasLeaderFilter(filters)).toBe(false)
    expect(teaCaseListFilters(filters, leader)).toEqual({
      status: 'open',
      severity: [],
      category: 'wrong_date',
      section: undefined,
    })
  })

  it('matches "Lærer" and the found range on the report, on every row for the faglig leder', () => {
    expect(
      teaCaseListFilters(
        {
          status: 'open',
          teacher: teacherId,
          foundFrom: '2026-10-01',
          foundThrough: '2026-10-17',
        },
        leader,
      ).section,
    ).toEqual({
      key: 'report',
      equals: { teacherMemberId: teacherId },
      range: { key: 'foundOn', from: '2026-10-01', through: '2026-10-17' },
      readers: { kind: 'all' },
    })
  })

  it('holds a deputy’s match to the rows where they read the report: their areas, what they own or reported', () => {
    expect(
      teaCaseListFilters({ status: 'open', foundFrom: '2026-10-01' }, deputy)
        .section,
    ).toEqual({
      key: 'report',
      range: { key: 'foundOn', from: '2026-10-01', through: undefined },
      readers: {
        kind: 'some',
        memberId: deputyId,
        owner: true,
        personRoles: ['reporter', 'corrector'],
        leaderAreas: ['mc'],
      },
    })
  })
})

describe('teaListRow (AC-10, AC-5, AC-6)', () => {
  it('shows a leader the report columns, the chip in days and "Innmeldt" from the report', () => {
    expect(teaListRow(leader, listed(), names, now)).toEqual({
      reference: 'TEA-4',
      classLabel: 'Klasse B',
      category: 'wrong_date',
      stage: 'new',
      step: 'reported',
      dueOn: '2026-10-16',
      chip: { kind: 'overdue', tone: 'danger', days: 1 },
      report: {
        studentReference: '40213',
        teacher: { memberId: teacherId, name: 'Tor Lærer' },
        foundOn: '2026-10-13',
      },
      reported: 'late',
    })
  })

  it('shows the reporter their own report, but an affected teacher none of it', () => {
    expect(teaListRow(reporter, listed(), names, now).report).toEqual({
      studentReference: '40213',
      teacher: { memberId: teacherId, name: 'Tor Lærer' },
      foundOn: '2026-10-13',
    })
    const theirs = teaListRow(affected, listed(), names, now)
    expect(theirs.report).toBeUndefined()
    expect(theirs.reported).toBeUndefined()
    expect(JSON.stringify(theirs)).not.toContain('40213')
  })

  it('hides the report from a deputy outside their area, and from one on a restricted case', () => {
    const outside = { ...deputy, deputyAreas: ['tractor'] as const }
    expect(teaListRow(outside, listed(), names, now).report).toBeUndefined()
    expect(
      teaListRow(deputy, listed({ audience: 'restricted' }), names, now).report,
    ).toBeUndefined()
    expect(teaListRow(deputy, listed(), names, now).report).toBeDefined()
  })

  it('takes "Innmeldt" from the correction for training never reported, which the reporter does not read', () => {
    const notRegistered = listed({
      category: 'not_registered',
      sectionValues: {
        report: { studentReference: '40213', reportTiming: 'unknown' },
        correction: { correctionTiming: 'on_time' },
      },
    })
    expect(teaListRow(leader, notRegistered, names, now).reported).toBe(
      'on_time',
    )
    expect(
      teaListRow(reporter, notRegistered, names, now).reported,
    ).toBeUndefined()
    // Not corrected yet: unknown.
    const uncorrected = listed({
      category: 'not_registered',
      sectionValues: { report: { studentReference: '40213' } },
    })
    expect(teaListRow(leader, uncorrected, names, now).reported).toBe('unknown')
  })

  it('says no teacher was named, apart from hiding the report', () => {
    const noTeacher = listed({
      sectionValues: { report: { studentReference: '40213' } },
    })
    expect(teaListRow(leader, noTeacher, names, now).report?.teacher).toBe(
      undefined,
    )
  })

  it('words a historic registration past its deadline as "Etterregistrering" for a reader of the report only', () => {
    const backfill = listed({
      sectionValues: {
        report: { studentReference: '40213', registrationType: 'backfill' },
      },
    })
    expect(teaListRow(leader, backfill, names, now).chip).toEqual({
      kind: 'backfill',
      tone: 'neutral',
    })
    expect(teaListRow(reporter, backfill, names, now).chip?.kind).toBe(
      'backfill',
    )
    // The affected teacher does not read the report, so they see the date's own chip.
    expect(teaListRow(affected, backfill, names, now).chip).toEqual({
      kind: 'overdue',
      tone: 'danger',
      days: 1,
    })
  })

  it('counts the days left, and has no chip once closed or without a due date', () => {
    expect(
      teaListRow(leader, listed({ dueOn: '2026-10-19' }), names, now).chip,
    ).toEqual({
      kind: 'due',
      tone: 'warning',
      dueOn: '2026-10-19',
      today: false,
      days: 2,
    })
    expect(
      teaListRow(
        leader,
        listed({ stage: 'closed', step: 'closed' }),
        names,
        now,
      ).chip,
    ).toBeUndefined()
    expect(
      teaListRow(leader, listed({ dueOn: undefined }), names, now).chip,
    ).toBeUndefined()
  })
})

describe('teaListTeacherIds', () => {
  it('names only the teachers of rows where the viewer reads the report', () => {
    const rows = [listed(), listed({ number: 5 })]
    expect(teaListTeacherIds(leader, rows)).toEqual([teacherId])
    expect(teaListTeacherIds(affected, rows)).toEqual([])
  })
})
