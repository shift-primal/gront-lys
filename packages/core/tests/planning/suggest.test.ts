import { describe, expect, it } from 'vitest'
import { createPlan, type PlanCtx } from '../../src/planning/plan.ts'
import {
  type SuggestionMember,
  suggestLines,
} from '../../src/planning/suggest.ts'

// Spec 0025, AC-2: the lines "Lag årsplan" suggests, and AC-1: the kept ones written with the
// plan, never needing a reason.

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const topics = {
  newTeacher: 'Oppfølging av ny lærer',
  routine: 'Årlig oppfølging',
}

const member = (
  n: number,
  over: Partial<SuggestionMember> = {},
): SuggestionMember => ({
  id: id(n),
  role: 'teacher',
  status: 'active',
  employmentStatus: 'active',
  employedFrom: undefined,
  ...over,
})

const lastYearLine = {
  id: id(100),
  memberId: id(1),
  kind: 'control' as const,
  classCode: 'B',
  topic: 'Trinn 3',
  periodStart: '2026-02-01',
  periodEnd: '2026-04-30',
  purpose: 'follow_up' as const,
  removedAt: undefined,
}

describe('suggestLines (AC-2)', () => {
  it('moves last year’s lines one year with the same months, kind, class, topic and purpose', () => {
    const lines = suggestLines({
      year: 2027,
      lastYear: [lastYearLine],
      members: [member(1)],
      offered: new Set(['B']),
      topics,
    })
    expect(lines).toEqual([
      {
        key: `last_year:${id(100)}`,
        memberId: id(1),
        kind: 'control',
        classCode: 'B',
        topic: 'Trinn 3',
        periodStart: '2027-02-01',
        periodEnd: '2027-04-30',
        purpose: 'follow_up',
        source: 'last_year',
      },
    ])
  })

  it('keeps February’s last day in a leap year', () => {
    const [line] = suggestLines({
      year: 2028,
      lastYear: [
        { ...lastYearLine, periodStart: '2027-02-01', periodEnd: '2027-02-28' },
      ],
      members: [member(1)],
      offered: new Set(['B']),
      topics,
    })
    expect(line?.periodEnd).toBe('2028-02-29')
  })

  it('drops a class no longer offered, and skips removed lines and teachers who left', () => {
    const lines = suggestLines({
      year: 2027,
      lastYear: [
        lastYearLine,
        { ...lastYearLine, id: id(101), removedAt: new Date() },
        { ...lastYearLine, id: id(102), memberId: id(2) },
        { ...lastYearLine, id: id(103), memberId: id(3) },
      ],
      members: [
        member(1),
        member(2, { employmentStatus: 'left' }),
        member(3, { status: 'deactivated' }),
      ],
      offered: new Set(),
      topics,
    })
    expect(lines.map((l) => [l.key, l.classCode])).toEqual([
      [`last_year:${id(100)}`, undefined],
    ])
  })

  it('suggests a month for a new teacher, a half year for anyone else, and nothing for the faglig leder', () => {
    const lines = suggestLines({
      year: 2027,
      lastYear: [],
      members: [
        // 10 December the year before: January.
        member(1, { employedFrom: '2026-12-10' }),
        // 15 March this year: April.
        member(2, { employedFrom: '2027-03-15' }),
        // Started in 2019: routine, first half.
        member(3, { employedFrom: '2019-08-01' }),
        // No start date: routine too.
        member(4),
        // Starts in December: capped at December.
        member(5, { employedFrom: '2027-12-01' }),
        // 1 January the year before is still new: January.
        member(6, { employedFrom: '2026-01-01' }),
        member(7, { role: 'deputy_lead', employedFrom: '2025-12-31' }),
        member(8, { role: 'faglig_leder' }),
        member(9, { role: 'office' }),
      ],
      offered: new Set(),
      topics,
    })
    expect(
      lines.map((l) => [
        l.memberId,
        l.purpose,
        l.source,
        l.topic,
        l.periodStart,
        l.periodEnd,
        l.kind,
      ]),
    ).toEqual([
      [
        id(1),
        'new_teacher',
        'new_teacher',
        topics.newTeacher,
        '2027-01-01',
        '2027-01-31',
        'both',
      ],
      [
        id(2),
        'new_teacher',
        'new_teacher',
        topics.newTeacher,
        '2027-04-01',
        '2027-04-30',
        'both',
      ],
      [
        id(3),
        'routine',
        'by_hand',
        topics.routine,
        '2027-01-01',
        '2027-06-30',
        'both',
      ],
      [
        id(4),
        'routine',
        'by_hand',
        topics.routine,
        '2027-01-01',
        '2027-06-30',
        'both',
      ],
      [
        id(5),
        'new_teacher',
        'new_teacher',
        topics.newTeacher,
        '2027-12-01',
        '2027-12-31',
        'both',
      ],
      [
        id(6),
        'new_teacher',
        'new_teacher',
        topics.newTeacher,
        '2027-01-01',
        '2027-01-31',
        'both',
      ],
      [
        id(7),
        'routine',
        'by_hand',
        topics.routine,
        '2027-01-01',
        '2027-06-30',
        'both',
      ],
    ])
  })

  it('gives a teacher with a line from last year no extra line', () => {
    const lines = suggestLines({
      year: 2027,
      lastYear: [lastYearLine],
      members: [member(1, { employedFrom: '2026-12-10' })],
      offered: new Set(['B']),
      topics,
    })
    expect(lines.map((l) => l.source)).toEqual(['last_year'])
  })

  it('suggests nothing with no teachers', () => {
    expect(
      suggestLines({
        year: 2027,
        lastYear: [],
        members: [],
        offered: new Set(),
        topics,
      }),
    ).toEqual([])
  })
})

describe('createPlan with kept suggestions (AC-1, AC-2)', () => {
  const ctx: PlanCtx = {
    now: new Date('2026-11-05T11:00:00Z'),
    actor: id(9),
  }

  it('writes each kept line with its line_added event and no reason', () => {
    const [suggested] = suggestLines({
      year: 2027,
      lastYear: [],
      members: [member(1)],
      offered: new Set(),
      topics,
    })
    if (!suggested) throw new Error('no suggestion')
    const result = createPlan(
      { id: id(50), year: 2027, lockOn: '2027-01-15', method: undefined },
      { exists: false, lines: [{ ...suggested, id: id(60) }] },
      ctx,
    )
    expect(result.ok && result.value.insertLines).toEqual([
      {
        id: id(60),
        planId: id(50),
        memberId: id(1),
        kind: 'both',
        classCode: undefined,
        topic: topics.routine,
        periodStart: '2027-01-01',
        periodEnd: '2027-06-30',
        purpose: 'routine',
        source: 'by_hand',
        comment: undefined,
      },
    ])
    expect(
      result.ok && result.value.events.map((e) => [e.kind, e.lineId, e.reason]),
    ).toEqual([
      ['plan_created', undefined, undefined],
      ['line_added', id(60), undefined],
    ])
  })
})
