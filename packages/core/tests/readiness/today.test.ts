import { describe, expect, it } from 'vitest'
import type {
  ClassReadiness,
  PersonReadiness,
  Readiness,
  ReadinessGap,
} from '../../src/readiness/readiness.ts'
import { todayGaps } from '../../src/readiness/today.ts'

// Spec 0034, AC-1, AC-4: what I dag takes from the readiness board.

const fix = { kind: 'tea', classCode: 'B' } as const

function gap<K extends string>(
  kind: K,
  tone: 'danger' | 'warning',
  date?: string,
): ReadinessGap<K> {
  return { kind, tone, rule: 'tof_5_3_1', fix, ...(date ? { date } : {}) }
}

const toneOf = (gaps: readonly ReadinessGap<string>[]) =>
  gaps.some((g) => g.tone === 'danger')
    ? ('danger' as const)
    : gaps.length > 0
      ? ('warning' as const)
      : ('ok' as const)

function cls(code: string, gaps: ClassReadiness['gaps']): ClassReadiness {
  return {
    code,
    cover: { by: 'none' },
    teaConfirmedOn: undefined,
    teacherCount: 1,
    gaps,
    tone: toneOf(gaps),
  }
}

function person(
  memberId: string,
  gaps: PersonReadiness['gaps'],
): PersonReadiness {
  return { memberId, gaps, tone: toneOf(gaps) }
}

const board = (
  classes: readonly ClassReadiness[],
  people: readonly PersonReadiness[],
  school: Readiness['school'] = { gaps: [], tone: 'ok' },
): Readiness => ({ school, classes, people, counts: { red: 0, yellow: 0 } })

describe('todayGaps', () => {
  it('gives each red class and person one row, named by its first red gap, with the count of the rest (AC-1)', () => {
    const { red } = todayGaps(
      board(
        [
          cls('B', [
            gap('tea_missing', 'warning'),
            gap('not_covered', 'danger'),
            gap('no_teacher', 'danger'),
          ]),
          cls('BE', [gap('tea_missing', 'warning')]),
        ],
        [
          person('a', [gap('authorisation_expired', 'danger')]),
          person('leader', [
            gap('leader_course_missing', 'danger'),
            gap('health_due', 'warning', '2027-02-01'),
          ]),
          person('ok', []),
        ],
      ),
      'leader',
    )
    expect(
      red.map((r) => [
        r.subject === 'class'
          ? r.code
          : r.subject === 'person'
            ? r.memberId
            : 'school',
        r.gap.kind,
        r.more,
        r.subject === 'person' ? r.leader : undefined,
      ]),
    ).toEqual([
      ['B', 'not_covered', 2, undefined],
      ['a', 'authorisation_expired', 0, false],
      ['leader', 'leader_course_missing', 1, true],
    ])
  })

  it('lists the yellow gaps that carry a coming date, red rows or not (AC-4)', () => {
    const { dated } = todayGaps(
      board(
        [cls('B', [gap('cover_expiring', 'warning', '2026-12-01')])],
        [
          person('a', [
            gap('authorisation_expired', 'danger'),
            gap('authorisation_expiring', 'warning', '2027-01-10'),
          ]),
          person('b', [
            gap('continuing_education_due', 'warning', '2027-06-30'),
            gap('health_unconfirmed', 'warning'),
            gap('plan_line_missing', 'warning'),
          ]),
        ],
      ),
      undefined,
    )
    expect(
      dated.map((d) => [
        d.subject === 'class' ? d.code : d.memberId,
        d.gap.kind,
        d.date,
      ]),
    ).toEqual([
      ['B', 'cover_expiring', '2026-12-01'],
      ['a', 'authorisation_expiring', '2027-01-10'],
      ['b', 'continuing_education_due', '2027-06-30'],
    ])
  })

  it('puts the school row first when the change notice is overdue (spec 0038, AC-13)', () => {
    const late = gap('change_notice_overdue', 'danger')
    const { red } = todayGaps(
      board([cls('B', [gap('not_covered', 'danger')])], [], {
        gaps: [late],
        tone: 'danger',
      }),
      undefined,
    )
    expect(red.map((r) => [r.subject, r.gap.kind])).toEqual([
      ['school', 'change_notice_overdue'],
      ['class', 'not_covered'],
    ])
    const yellow = todayGaps(
      board([], [], {
        gaps: [gap('change_notice_due', 'warning')],
        tone: 'warning',
      }),
      undefined,
    )
    expect(yellow.red).toEqual([])
    expect(yellow.dated).toEqual([])
  })
})
