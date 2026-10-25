import type {
  ClassGapKind,
  PersonGapKind,
  ReadinessRule,
  ReadinessTone,
  SchoolGapKind,
} from '@gront-lys/core/readiness'
import { m } from '@gront-lys/i18n/messages'
import { day, partWord } from '#/features/teachers/words'
import type { ReadinessGapView } from './actions'

// The board's words (spec 0022): every gap kind and rule code from core, worded here (AC-5, AC-6,
// AC-8). A test checks every kind and rule has its words.

type Kind = ClassGapKind | PersonGapKind | SchoolGapKind
type Gap = ReadinessGapView<Kind>

const dateOf = (gap: Gap) => (gap.date ? day(gap.date) : '')
const classOf = (gap: Gap) => gap.classLabel ?? ''
const partOf = (gap: Gap) => (gap.part ? partWord(gap.part) : '')

const countOf = (gap: Gap) => gap.count ?? 0

// A gap's React key: everything its words name, so two etterutdanning parts due on the same day
// stay two keys (usertest 2026-10-25).
export function gapKey(gap: Gap): string {
  return [gap.kind, gap.classLabel, gap.part, gap.year, gap.date].join('-')
}

const gapWords: Readonly<Record<Kind, (gap: Gap) => string>> = {
  no_leader: () => m.readiness_gap_no_leader(),
  not_covered: (gap) =>
    gap.name
      ? m.readiness_gap_not_covered_holder({
          name: gap.name,
          klasse: classOf(gap),
        })
      : gap.inDeputyArea
        ? m.readiness_gap_not_covered({ klasse: classOf(gap) })
        : // Only AM146, A1, A2, A and T can have a medansvarlig (tof § 6-6 (5)).
          m.readiness_gap_not_covered_leader({ klasse: classOf(gap) }),
  no_teacher: (gap) => m.readiness_gap_no_teacher({ klasse: classOf(gap) }),
  cover_expiring: (gap) =>
    m.readiness_gap_cover_expiring({ klasse: classOf(gap), date: dateOf(gap) }),
  // Issue 238: the class hangs on one person whose period ends with a part missing.
  cover_lapsing: (gap) => {
    const words = {
      name: gap.name ?? '',
      klasse: classOf(gap),
      part: partOf(gap),
      date: dateOf(gap),
    }
    // Both the faglig leder and the medansvarlig cover it, and both lose it.
    return countOf(gap) > 1
      ? m.readiness_gap_cover_lapsing_both(words)
      : m.readiness_gap_cover_lapsing(words)
  },
  tea_missing: () => m.readiness_gap_tea_missing(),
  authorisation_expired: (gap) =>
    m.readiness_gap_authorisation_expired({
      klasse: classOf(gap),
      date: dateOf(gap),
    }),
  authorisation_expiring: (gap) =>
    m.readiness_gap_authorisation_expiring({
      klasse: classOf(gap),
      date: dateOf(gap),
    }),
  authorisation_waiting: (gap) =>
    m.readiness_gap_authorisation_waiting({ klasse: classOf(gap) }),
  first_aid_instructor_missing: () => m.readiness_gap_first_aid(),
  approval_period_missing: () => m.readiness_gap_approval_period_missing(),
  health_due: (gap) => m.readiness_gap_health_due({ date: dateOf(gap) }),
  health_unconfirmed: (gap) =>
    m.readiness_gap_health_unconfirmed({ date: dateOf(gap) }),
  continuing_education_due: (gap) =>
    m.readiness_gap_continuing_education_due({
      part: partOf(gap),
      date: dateOf(gap),
    }),
  continuing_education_missing: (gap) =>
    m.readiness_gap_continuing_education_missing({
      part: partOf(gap),
      date: dateOf(gap),
    }),
  continuing_education_on_hold: (gap) =>
    m.readiness_gap_continuing_education_on_hold({ part: partOf(gap) }),
  b96_without_be: () => m.readiness_gap_b96_without_be(),
  deputy_without_area: () => m.readiness_gap_deputy_without_area(),
  leader_course_missing: () => m.readiness_gap_leader_course(),
  plan_line_missing: (gap) =>
    m.readiness_gap_plan_line_missing({ year: gap.year ?? '' }),
  // Spec 0038, AC-3 and AC-13.
  change_notice_not_started: () => m.readiness_gap_change_notice_not_started(),
  change_notice_overdue: (gap) =>
    countOf(gap) === 1
      ? m.readiness_gap_change_notice_overdue_one()
      : m.readiness_gap_change_notice_overdue_many({
          count: String(countOf(gap)),
        }),
  change_notice_due: (gap) =>
    countOf(gap) === 1
      ? m.readiness_gap_change_notice_due_one()
      : m.readiness_gap_change_notice_due_many({
          count: String(countOf(gap)),
        }),
}

export function gapText(gap: Gap): string {
  return gapWords[gap.kind](gap)
}

export const ruleWords: Readonly<Record<ReadinessRule, () => string>> = {
  tof_5_3_1: m.readiness_rule_tof_5_3_1,
  tof_6_6_1_j: m.readiness_rule_tof_6_6_1_j,
  tof_6_6_1_f: m.readiness_rule_tof_6_6_1_f,
  tof_5_2: m.readiness_rule_tof_5_2,
  tlf_18: m.readiness_rule_tlf_18,
  tlf_18_5: m.readiness_rule_tlf_18_5,
  tlf_21: m.readiness_rule_tlf_21,
  tlf_19_1: m.readiness_rule_tlf_19_1,
  tlf_19_2: m.readiness_rule_tlf_19_2,
  tlf_19_3: m.readiness_rule_tlf_19_3,
  svv_new_approval: m.readiness_rule_svv_new_approval,
  tlf_9_1: m.readiness_rule_tlf_9_1,
  tof_6_1_5: m.readiness_rule_tof_6_1_5,
  tof_6_6_5: m.readiness_rule_tof_6_6_5,
  tlf_5_1: m.readiness_rule_tlf_5_1,
  tof_6_6_2: m.readiness_rule_tof_6_6_2,
  tof_5_3_6: m.readiness_rule_tof_5_3_6,
}

export const gapKinds = Object.keys(gapWords) as readonly Kind[]

const statusWords: Readonly<Record<ReadinessTone, () => string>> = {
  ok: m.readiness_status_ok,
  warning: m.readiness_status_warning,
  danger: m.readiness_status_danger,
}

export function statusWord(tone: ReadinessTone): string {
  return statusWords[tone]()
}
