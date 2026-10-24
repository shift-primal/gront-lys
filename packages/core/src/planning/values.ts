import type { MemberRole } from '../tenancy/values.ts'

// The annual plan (spec 0025). These arrays also generate the database CHECK constraints, so a
// change here needs a migration in the same change.

// Who the plan has lines for (AC-2, AC-3). The faglig leder never gets a line.
export const planRoles = [
  'teacher',
  'deputy_lead',
] as const satisfies readonly MemberRole[]
export type PlanRole = (typeof planRoles)[number]

// "Hva" on a line (AC-3).
export const planLineKinds = ['guidance', 'control', 'both'] as const
export type PlanLineKind = (typeof planLineKinds)[number]

// "Formål" on a line (AC-3).
export const planPurposes = [
  'routine',
  'new_teacher',
  'follow_up',
  'other',
] as const
export type PlanPurpose = (typeof planPurposes)[number]

// Where a line came from (AC-2): moved from last year's plan, suggested for a new teacher, or
// added by hand.
export const planLineSources = ['last_year', 'new_teacher', 'by_hand'] as const
export type PlanLineSource = (typeof planLineSources)[number]

// "Hvordan" on an execution (AC-7).
export const executionMethods = [
  'lesson_observation',
  'conversation',
  'records_review',
  'other',
] as const
export type ExecutionMethod = (typeof executionMethods)[number]

// What `plan_event` records (AC-5).
export const planEventKinds = [
  'plan_created',
  'method_saved',
  'lock_moved',
  'line_added',
  'line_changed',
  'line_removed',
  'execution_added',
  'execution_withdrawn',
  'execution_confirmed',
  'gap_reason_set',
  'plan_closed',
  'plan_reopened',
] as const
export type PlanEventKind = (typeof planEventKinds)[number]

// The kinds that may carry free text, and so may be redacted (AC-5). Redacting one nulls its
// whole body and reason; the database's append only trigger holds the same list.
export const redactablePlanEventKinds = [
  'method_saved',
  'line_added',
  'line_changed',
  'line_removed',
  'execution_added',
  'execution_withdrawn',
  'gap_reason_set',
  'plan_reopened',
] as const satisfies readonly PlanEventKind[]

// The kinds that always carry a reason unless redacted (`plan_event_reason_required`).
export const reasonPlanEventKinds = [
  'execution_withdrawn',
  'plan_reopened',
] as const satisfies readonly PlanEventKind[]

// The years a plan may be for (`annual_plan_year_range`).
export const planYearRange = { min: 2020, max: 2100 } as const

// The longest text each field takes, the same as the database CHECKs.
export const planTextMax = {
  topic: 200,
  comment: 1000,
  method: 4000,
  note: 4000,
  reason: 1000,
} as const

// The day a plan locks by default (AC-1): 15 January, unless a later start gives it a month.
export const defaultLockDay = '01-15'
export const lockGraceDays = 30

// From this day of the year the next year's plan may be made (AC-1): 1 December, the day the
// year can be closed (spec 0033, AC-7).
export const nextYearFrom = '12-01'

// From this day of the plan year the faglig leder may close it (AC-16).
export const closeFrom = '12-01'
