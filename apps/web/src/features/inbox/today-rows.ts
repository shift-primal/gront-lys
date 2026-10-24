import type { TodayExtras } from '@gront-lys/core/inbox'
import type { PlanSummaryView } from '#/features/planning/actions'
import type {
  ReadinessSummaryView,
  TodayDatedGapView,
  TodayGapView,
} from '#/features/readiness/actions'

// A dated row of Senere besides the cases (spec 0034, AC-4, AC-5): a month of plan lines, the lock
// date, next year's plan, a dated yellow gap. `mine` marks a member's own lines, linking to "Min
// plan"; `from` next year's plan before the day it may be made.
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

// What I dag ranks besides the inbox, from the plan and readiness summaries as loaded: each is
// undefined when the role has none or its read failed, and then adds no row (spec 0034, AC-6).
// The page and the nav count both build it here, so the two never disagree.
export function todayExtras(
  plan: PlanSummaryView | undefined,
  readiness: ReadinessSummaryView | undefined,
): TodayExtras<TodayGapView, TodayLaterView> {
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
  ]
  return {
    plan: plan && { kind: plan.kind, count: plan.count, year: plan.year },
    gaps: readiness?.red,
    missingPlan: calendar?.missing,
    later,
  }
}
