import type { TodayExtras } from '@gront-lys/core/inbox'
import type { MemberRole } from '@gront-lys/core/tenancy'
import type { PlanSummaryView } from '#/features/planning/actions'
import type {
  ReadinessSummaryView,
  TodayDatedGapView,
  TodayGapView,
} from '#/features/readiness/actions'
import type {
  MyApprovalView,
  OwnApprovalView,
} from '#/features/teachers/my-approval'

// A dated row of Senere besides the cases (spec 0034, AC-4, AC-5): a month of plan lines, the lock
// date, next year's plan, a dated yellow gap, the viewer's own approval (issue 238). `mine` marks
// a member's own lines, linking to "Min plan"; `from` next year's plan before the day it may be
// made.
export type TodayLaterView =
  | {
      readonly kind: 'plan_month'
      readonly key: string
      readonly dueOn: string
      readonly year: number
      readonly count: number
      readonly mine: boolean
    }
  | {
      readonly kind: 'plan_lock'
      readonly key: string
      readonly dueOn: string
      readonly year: number
    }
  | {
      readonly kind: 'plan_next'
      readonly key: string
      readonly dueOn: string
      readonly year: number
      readonly from: boolean
    }
  | ({ readonly kind: 'gap' } & TodayDatedGapView)
  // The viewer's own etterutdanning part or health certificate (issue 238).
  | ({ readonly kind: 'own' } & OwnApprovalView)

// A Neste row about the readiness board, or about the viewer's own approval (issue 238).
export type TodayGapRowView = TodayGapView | OwnApprovalView

// Issue 238: a teacher's or deputy's own approval rows. The faglig leder has them on the board.
export function ownsApproval(role: MemberRole): boolean {
  return role === 'teacher' || role === 'deputy_lead'
}

// What I dag ranks besides the inbox, from the plan and readiness summaries as loaded: each is
// undefined when the role has none or its read failed, and then adds no row (spec 0034, AC-6).
// The page and the nav count both build it here, so the two never disagree.
export function todayExtras(
  plan: PlanSummaryView | undefined,
  readiness: ReadinessSummaryView | undefined,
  own?: MyApprovalView | undefined,
): TodayExtras<TodayGapRowView, TodayLaterView> {
  const calendar = plan?.calendar
  const later: TodayLaterView[] = [
    ...(plan?.upcoming ?? []).map(
      (month): TodayLaterView => ({
        kind: 'plan_month',
        key: `plan_month:${month.endOn}`,
        dueOn: month.endOn,
        year: month.year,
        count: month.count,
        mine: plan?.kind === 'confirm',
      }),
    ),
    ...(calendar?.locks ?? []).map(
      (lock): TodayLaterView => ({
        kind: 'plan_lock',
        key: `plan_lock:${lock.year}`,
        dueOn: lock.lockOn,
        year: lock.year,
      }),
    ),
    ...(calendar?.next
      ? [
          {
            kind: 'plan_next',
            key: `plan_next:${calendar.next.year}`,
            dueOn: calendar.next.on,
            year: calendar.next.year,
            from: calendar.next.kind === 'from',
          } as const,
        ]
      : []),
    ...(readiness?.dated ?? []).map(
      (gap): TodayLaterView => ({ kind: 'gap', ...gap }),
    ),
    ...(own?.later ?? []).map(
      (row): TodayLaterView => ({ kind: 'own', ...row }),
    ),
  ]
  const gaps =
    readiness || own
      ? [...(own?.neste ?? []), ...(readiness?.red ?? [])]
      : undefined
  return {
    plan: plan && { kind: plan.kind, count: plan.count, year: plan.year },
    gaps,
    missingPlan: calendar?.missing,
    later,
  }
}
