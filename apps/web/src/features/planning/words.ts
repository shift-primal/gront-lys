import {
  type ExecutionMethod,
  executionMethods,
  type LineStatus,
  type PeriodChoice,
  type PlanLineKind,
  type PlanPeriod,
  type PlanPurpose,
  type PlanStatusFilter,
  periodOf,
  planLineKinds,
  planPurposes,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { fieldMessage } from '#/features/cases/form-errors'
import { dayText } from '#/features/cases/labels'
import type { PlanHistoryView } from './actions'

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

// A line's status as a badge (AC-12): overdue with its days late, "Sluttet" for a teacher who left,
// and "Gjennomført etter perioden" for a line first carried out after its period (issue 236).
export function statusBadge(
  status: LineStatus,
  daysLate: number | undefined,
  addedLate = false,
  doneLate = false,
): { readonly text: string; readonly tone: BadgeTone } {
  // A line added after its period is a record of earlier work (spec 0033, AC-4).
  if (status === 'planned' && addedLate) {
    return { text: m.plan_status_added_late(), tone: 'neutral' }
  }
  switch (status) {
    case 'done':
      return {
        text: doneLate ? m.plan_status_done_late() : m.plan_status_done(),
        tone: 'ok',
      }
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

// "Planlagt 1. halvår, gjennomført 24. oktober 2026." (issue 236), under a line done after its
// period, with "Grunn: …" when the line keeps a reason.
export function doneLateText(
  period: PlanPeriod,
  doneOn: string,
  reason?: string,
): string {
  const dates = m.plan_done_late({
    period: periodText(period).toLowerCase(),
    date: day(doneOn),
  })
  return reason ? `${dates} ${m.plan_done_late_reason({ reason })}` : dates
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
  stale: () => m.plan_error_stale(),
  plan_locked: () => m.plan_error_plan_locked(),
  line_has_execution: () => m.plan_error_line_has_execution(),
  already_redacted: () => m.plan_error_already_redacted(),
  not_redactable: () => m.plan_error_not_redactable(),
  execution_withdrawn: () => m.plan_error_execution_withdrawn(),
  too_early: () => m.plan_error_too_early(),
  gap_reason_required: () => m.plan_error_gap_reason_required(),
  not_found: () => m.plan_error_not_found(),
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

// "Viser <n> linjer" after a filter change, for screen readers (issue 167).
export function filterResultText(count: number): string {
  return count === 1
    ? m.plan_filter_result_one()
    : m.plan_filter_result({ count })
}

// A history body's values are what the app wrote; anything else reads as nothing.
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const fromTo = (
  body: Readonly<Record<string, unknown>>,
  key: string,
): { readonly from: unknown; readonly to: unknown } | undefined => {
  const value = body[key]
  return typeof value === 'object' && value !== null
    ? (value as { from: unknown; to: unknown })
    : undefined
}

const oneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
): T | undefined =>
  typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined

const periodWords = (start: unknown, end: unknown): string | undefined => {
  const s = text(start)
  const e = text(end)
  return s && e ? periodText(periodOf({ start: s, end: e })) : undefined
}

type Lookup = {
  readonly names: Readonly<Record<string, string>>
  readonly classLabels: Readonly<Record<string, string>>
}

// "Hva: Veiledning → Kontroll", one per changed field of a `line_changed` (AC-5).
function lineChanges(
  body: Readonly<Record<string, unknown>>,
  lookup: Lookup,
): string[] {
  const none = m.plan_event_change_empty()
  const change = (
    field: string,
    from: string | undefined,
    to: string | undefined,
  ) => m.plan_event_change({ field, from: from ?? none, to: to ?? none })
  const changes: string[] = []
  const kind = fromTo(body, 'kind')
  if (kind) {
    const word = (v: unknown) => {
      const k = oneOf(planLineKinds, v)
      return k ? kindWords[k]() : undefined
    }
    changes.push(change(m.plan_field_kind(), word(kind.from), word(kind.to)))
  }
  const klass = fromTo(body, 'classCode')
  if (klass) {
    const word = (v: unknown) => {
      const code = text(v)
      return code ? (lookup.classLabels[code] ?? code) : undefined
    }
    changes.push(change(m.plan_field_class(), word(klass.from), word(klass.to)))
  }
  const topic = fromTo(body, 'topic')
  if (topic) {
    changes.push(change(m.plan_field_topic(), text(topic.from), text(topic.to)))
  }
  const start = fromTo(body, 'periodStart')
  const end = fromTo(body, 'periodEnd')
  if (start && end) {
    changes.push(
      change(
        m.plan_field_when(),
        periodWords(start.from, end.from),
        periodWords(start.to, end.to),
      ),
    )
  }
  const purpose = fromTo(body, 'purpose')
  if (purpose) {
    const word = (v: unknown) => {
      const p = oneOf(planPurposes, v)
      return p ? purposeWords[p]() : undefined
    }
    changes.push(
      change(m.plan_field_purpose(), word(purpose.from), word(purpose.to)),
    )
  }
  const comment = fromTo(body, 'comment')
  if (comment) {
    changes.push(
      change(m.plan_field_comment(), text(comment.from), text(comment.to)),
    )
  }
  return changes
}

// What a history line says happened (AC-5): its first line, then any changes, one per line.
// A redacted line says "Innhold fjernet", since its values are gone.
export function historyWords(
  event: PlanHistoryView,
  lookup: Lookup,
): readonly string[] {
  if (event.redaction) return [m.plan_event_redacted()]
  const body = event.body ?? {}
  switch (event.kind) {
    case 'plan_created':
      return [
        m.plan_event_plan_created({
          year: String(body.year ?? ''),
          date: day(text(body.lockOn) ?? ''),
        }),
      ]
    case 'method_saved':
      return [
        m.plan_event_method_saved({
          text: text(fromTo(body, 'method')?.to) ?? '',
        }),
      ]
    case 'lock_moved': {
      const lock = fromTo(body, 'lockOn')
      return [
        m.plan_event_lock_moved({
          from: day(text(lock?.from) ?? ''),
          to: day(text(lock?.to) ?? ''),
        }),
      ]
    }
    case 'line_added': {
      const kind = oneOf(planLineKinds, body.kind)
      const memberId = text(body.memberId)
      return [
        m.plan_event_line_added({
          name: (memberId && lookup.names[memberId]) || m.plan_someone(),
          kind: kind ? kindWords[kind]() : '',
          topic: text(body.topic) ?? '',
          period: periodWords(body.periodStart, body.periodEnd) ?? '',
        }),
      ]
    }
    case 'line_changed':
      return [m.plan_event_line_changed(), ...lineChanges(body, lookup)]
    case 'line_removed':
      return [m.plan_event_line_removed()]
    case 'execution_added': {
      const method = oneOf(executionMethods, body.method)
      return [
        m.plan_event_execution_added({
          date: day(text(body.doneOn) ?? ''),
          method: method ? methodWords[method]() : '',
          note: text(body.note) ?? '',
        }),
      ]
    }
    case 'execution_withdrawn':
      return [m.plan_event_execution_withdrawn()]
    case 'execution_confirmed':
      return [m.plan_event_execution_confirmed()]
    case 'gap_reason_set':
      return [
        m.plan_event_gap_reason_set({
          text: text(fromTo(body, 'gapReason')?.to) ?? '',
        }),
      ]
    case 'plan_closed':
      return [m.plan_event_plan_closed()]
    case 'plan_reopened':
      return [m.plan_event_plan_reopened()]
  }
}
