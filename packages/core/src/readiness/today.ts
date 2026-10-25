import { addDays } from '../oslo.ts'
import { classGroupOf } from '../people/approval-period.ts'
import {
  type ClassGapKind,
  coverLapseWithinDays,
  ownApproval,
  type PersonGapKind,
  type Readiness,
  type ReadinessGap,
  type ReadinessMember,
  type SchoolGapKind,
} from './readiness.ts'

// What I dag takes from the readiness board (spec 0034, AC-1, AC-4): the red school row, every red
// class and person as one row, named by its worst gap, and every yellow gap that carries a date.
// Ids and kinds only; the edge adds names and words.

export type ReadinessRedRow =
  | {
      // The school's own row (spec 0038, AC-13): the change notice past its deadline.
      readonly subject: 'school'
      readonly gap: ReadinessGap<SchoolGapKind>
      readonly more: number
    }
  | {
      readonly subject: 'class'
      readonly code: string
      // The first red gap in the board's order, and how many other gaps the row has.
      readonly gap: ReadinessGap<ClassGapKind>
      readonly more: number
    }
  | {
      readonly subject: 'person'
      readonly memberId: string
      readonly leader: boolean
      readonly gap: ReadinessGap<PersonGapKind>
      readonly more: number
    }

export type ReadinessDatedGap =
  | {
      readonly subject: 'class'
      readonly code: string
      readonly gap: ReadinessGap<ClassGapKind>
      readonly date: string
    }
  | {
      readonly subject: 'person'
      readonly memberId: string
      readonly gap: ReadinessGap<PersonGapKind>
      readonly date: string
    }

// The yellow gaps with a date that comes (AC-4): an approval or cover running out, a health
// certificate or an etterutdanning part due. They show for as long as the board shows them.
const datedKinds: readonly (ClassGapKind | PersonGapKind)[] = [
  'authorisation_expiring',
  'cover_expiring',
  'health_due',
  'continuing_education_due',
]

function worst<K extends string>(
  gaps: readonly ReadinessGap<K>[],
): ReadinessGap<K> | undefined {
  return gaps.find((g) => g.tone === 'danger')
}

function dated<K extends string>(
  gaps: readonly ReadinessGap<K>[],
): readonly (ReadinessGap<K> & { readonly date: string })[] {
  return gaps.flatMap((g) =>
    g.tone === 'warning' &&
    g.date !== undefined &&
    (datedKinds as readonly string[]).includes(g.kind)
      ? [{ ...g, date: g.date }]
      : [],
  )
}

// The rows for I dag, in the board's order: the school (spec 0038), classes, then people;
// `leaderId` marks the faglig leder's own row, which I dag puts first among the people (AC-2).
export function todayGaps(
  board: Readiness,
  leaderId: string | undefined,
): {
  readonly red: readonly ReadinessRedRow[]
  readonly dated: readonly ReadinessDatedGap[]
} {
  const red: ReadinessRedRow[] = []
  const due: ReadinessDatedGap[] = []
  const school =
    board.school.tone === 'danger' ? worst(board.school.gaps) : undefined
  if (school) {
    red.push({
      subject: 'school',
      gap: school,
      more: board.school.gaps.length - 1,
    })
  }
  for (const c of board.classes) {
    const gap = c.tone === 'danger' ? worst(c.gaps) : undefined
    if (gap) {
      red.push({
        subject: 'class',
        code: c.code,
        gap,
        more: c.gaps.length - 1,
      })
    }
    for (const g of dated(c.gaps)) {
      due.push({ subject: 'class', code: c.code, gap: g, date: g.date })
    }
  }
  for (const p of board.people) {
    const gap = p.tone === 'danger' ? worst(p.gaps) : undefined
    if (gap) {
      red.push({
        subject: 'person',
        memberId: p.memberId,
        leader: p.memberId === leaderId,
        gap,
        more: p.gaps.length - 1,
      })
    }
    for (const g of dated(p.gaps)) {
      due.push({
        subject: 'person',
        memberId: p.memberId,
        gap: g,
        date: g.date,
      })
    }
  }
  return { red, dated: due }
}

// One row about the viewer's own approval on their I dag (issue 238): an etterutdanning part or
// the health certificate, with the classes the part keeps. In Neste once the part is missing
// (`overdue`), or due with the period end within `coverLapseWithinDays`; else in Senere by its
// date.
export type OwnApprovalRow = {
  readonly gap: ReadinessGap<PersonGapKind> & { readonly date: string }
  readonly neste: boolean
  readonly overdue: boolean
  // The active classes the part keeps, every one for the general part (tlf § 19 (1), (2)).
  readonly classCodes: readonly string[]
}

// Kinds the person acts on themselves. The new period after the end is the leader's to type, so
// `health_unconfirmed` and `approval_period_missing` stay on the leader's board. A part on hold
// waits on the general part, whose own missing row already says it.
const ownKinds: readonly PersonGapKind[] = [
  'continuing_education_missing',
  'continuing_education_due',
  'health_due',
]

export function ownApprovalRows(
  member: ReadinessMember,
  today: string,
): readonly OwnApprovalRow[] {
  const { gaps, activeCodes } = ownApproval(member, today)
  const soon = addDays(today, coverLapseWithinDays)
  return gaps.flatMap((gap): OwnApprovalRow[] => {
    if (!ownKinds.includes(gap.kind) || gap.date === undefined) return []
    const overdue = gap.kind === 'continuing_education_missing'
    const part = gap.part
    return [
      {
        gap: { ...gap, date: gap.date },
        overdue,
        neste: overdue || (gap.kind !== 'health_due' && gap.date <= soon),
        classCodes:
          part === undefined || part === 'general'
            ? activeCodes
            : activeCodes.filter((code) => classGroupOf(code) === part),
      },
    ]
  })
}
