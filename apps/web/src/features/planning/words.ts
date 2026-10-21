import type {
  ExecutionMethod,
  LineStatus,
  PeriodChoice,
  PlanLineKind,
  PlanPeriod,
  PlanPurpose,
  PlanStatusFilter,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { fieldMessage } from '#/features/cases/form-errors'
import { dayText } from '#/features/cases/labels'

// The annual plan's words (spec 0025): kinds, purposes, methods, periods, statuses and refusals
// in bokmål, never a code.

export function day(value: string): string {
  return dayText(value, true)
}

export const kindWords: Readonly<Record<PlanLineKind, () => string>> = {
  guidance: m.plan_kind_guidance,
  control: m.plan_kind_control,
  both: m.plan_kind_both,
}

export const purposeWords: Readonly<Record<PlanPurpose, () => string>> = {
  routine: m.plan_purpose_routine,
  new_teacher: m.plan_purpose_new_teacher,
  follow_up: m.plan_purpose_follow_up,
  other: m.plan_purpose_other,
}

export const methodWords: Readonly<Record<ExecutionMethod, () => string>> = {
  lesson_observation: m.plan_method_lesson_observation,
  conversation: m.plan_method_conversation,
  records_review: m.plan_method_records_review,
  other: m.plan_method_other,
}

export const periodChoiceWords: Readonly<Record<PeriodChoice, () => string>> = {
  month: m.plan_when_month,
  months: m.plan_when_months,
  first_half: m.plan_when_first_half,
  second_half: m.plan_when_second_half,
}

export const statusFilterWords: Readonly<
  Record<PlanStatusFilter, () => string>
> = {
  alle: m.plan_filter_all,
  forsinket: m.plan_filter_overdue,
  ikke_gjennomfort: m.plan_filter_not_done,
  gjennomfort: m.plan_filter_done,
}

const monthFormat = new Intl.DateTimeFormat('nb-NO', {
  month: 'long',
  timeZone: 'UTC',
})

// A month's name, "januar" through "desember".
export function monthName(month: number): string {
  return monthFormat.format(new Date(Date.UTC(2000, month - 1, 1)))
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// "Når" on a line (AC-3): "Mars", "Mars til juni", "1. halvår".
export function periodText(period: PlanPeriod): string {
  switch (period.kind) {
    case 'month':
      return capital(monthName(period.month))
    case 'months':
      return capital(
        m.plan_period_months({
          from: monthName(period.from),
          to: monthName(period.to),
        }),
      )
    case 'half':
      return period.half === 1
        ? m.plan_period_first_half()
        : m.plan_period_second_half()
  }
}

// A line's status as a badge (AC-12): overdue with its days late, "Sluttet" for a teacher who left.
export function statusBadge(
  status: LineStatus,
  daysLate: number | undefined,
): { readonly text: string; readonly tone: BadgeTone } {
  switch (status) {
    case 'done':
      return { text: m.plan_status_done(), tone: 'ok' }
    case 'overdue':
      return {
        text:
          daysLate === 1
            ? m.plan_status_overdue_one()
            : m.plan_status_overdue({ count: daysLate ?? 0 }),
        tone: 'danger',
      }
    case 'left':
      return { text: m.plan_status_left(), tone: 'neutral' }
    case 'removed':
      return { text: m.plan_status_removed(), tone: 'neutral' }
    case 'planned':
      return { text: m.plan_status_planned(), tone: 'info' }
  }
}

export function executionsText(count: number): string {
  return count === 1 ? m.plan_executions_one() : m.plan_executions({ count })
}

const refusals: Readonly<Record<string, (year: number) => string>> = {
  plan_exists: (year) => m.plan_error_plan_exists({ year }),
  invalid_year: () => m.plan_error_invalid_year(),
  lock_outside_year: () => m.plan_error_lock_outside_year(),
  lock_in_past: () => m.plan_error_lock_in_past(),
  plan_closed: () => m.plan_error_plan_closed(),
  reason_required: () => m.plan_error_reason_required(),
  member_not_planned: () => m.plan_error_member_not_planned(),
  period_outside_year: () => m.plan_error_period_outside_year(),
  period_reversed: () => m.plan_error_period_reversed(),
  invalid_class: () => m.plan_error_invalid_class(),
  line_removed: () => m.plan_error_line_removed(),
  line_left: () => m.plan_error_line_left(),
  date_in_future: () => m.case_error_date_in_future(),
  date_outside_year: () => m.plan_error_date_outside_year(),
  co_present_invalid: () => m.plan_error_co_present_invalid(),
  invalid_hospitering: () => m.plan_error_invalid_hospitering(),
  hospitering_counted: () => m.case_error_hospitering_counted(),
  read_only: () => m.plan_error_read_only(),
}

// A refusal the server answered, as words; anything unknown gets the plain retry line.
export function refusalText(error: string, year: number): string {
  return refusals[error]?.(year) ?? m.admin_failed()
}

// A field's first issue: the plan's own codes from core's refinements, then the shared words.
export function planFieldError(
  errors: readonly unknown[],
  year: number,
): string | undefined {
  const issue = errors.find(
    (e): e is { message?: unknown } => typeof e === 'object' && e !== null,
  )
  if (!issue) return undefined
  if (issue.message === 'period_reversed') {
    return refusalText('period_reversed', year)
  }
  return fieldMessage(errors)
}
