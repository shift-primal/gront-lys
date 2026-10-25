import { daysLeft, isOverdue } from '../cases/due.ts'
import { addDays, osloDay } from '../oslo.ts'
import type { EmploymentStatus } from '../people/teacher.ts'
import { err, ok, type Result } from '../result.ts'
import type { MemberRole, MemberStatus } from '../tenancy/values.ts'
import type {
  AddPlanExecutionForm,
  AddPlanLineForm,
  CountHospiteringForm,
  CreatePlanForm,
} from './forms.ts'
import { periodFromFields } from './forms.ts'
import { inYear, periodDates } from './period.ts'
import type { SuggestedLine } from './suggest.ts'
import {
  defaultLockDay,
  type ExecutionMethod,
  lockGraceDays,
  nextYearFrom,
  type PlanEventKind,
  type PlanLineKind,
  type PlanLineSource,
  type PlanPurpose,
  planRoles,
} from './values.ts'

// The plan actions (spec 0025). Each takes what is stored, the form and `ctx`, checks every rule
// and returns the rows and events to write, never writing anything itself. The edge (packages/db)
// runs it under the plan's row lock and writes the change in one transaction.

export type PlanCtx = {
  readonly now: Date
  // The acting member: the faglig leder for every write but a teacher's confirm.
  readonly actor: string
}

export type PlanRow = {
  readonly id: string
  readonly year: number
  readonly lockOn: string
  readonly method: string | undefined
  readonly closedAt: Date | undefined
  readonly version: number
}

export type PlanLineRow = {
  readonly id: string
  readonly planId: string
  readonly memberId: string
  readonly kind: PlanLineKind
  readonly classCode: string | undefined
  readonly topic: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly purpose: PlanPurpose
  readonly source: PlanLineSource
  readonly comment: string | undefined
  // The Oslo day the line was added; never changes. A line is never overdue for a period that had
  // ended by then (spec 0033, AC-3, AC-4).
  readonly addedOn: string
  readonly removedAt: Date | undefined
  readonly gapReason: string | undefined
  readonly version: number
}

export type PlanExecutionRow = {
  readonly id: string
  readonly lineId: string
  readonly doneOn: string
  readonly method: ExecutionMethod
  readonly hospiteringCaseId: string | undefined
  readonly note: string
  readonly performedByMemberId: string
  readonly coPresentMemberId: string | undefined
  readonly teacherConfirmedAt: Date | undefined
  readonly withdrawnAt: Date | undefined
  readonly withdrawnReason: string | undefined
  readonly version: number
}

export type NewPlan = Omit<PlanRow, 'version' | 'closedAt'>
export type NewPlanLine = Omit<
  PlanLineRow,
  'version' | 'removedAt' | 'gapReason'
>
export type NewPlanExecution = Omit<
  PlanExecutionRow,
  'version' | 'teacherConfirmedAt' | 'withdrawnAt' | 'withdrawnReason'
>

// One history line (AC-5). The edge adds the actor and `created_at` from `ctx`.
export type NewPlanEvent = {
  readonly kind: PlanEventKind
  readonly lineId?: string
  readonly executionId?: string
  readonly body?: Readonly<Record<string, unknown>>
  readonly reason?: string
}

// What a plan edit sets (AC-4, AC-16): the lock date, the method text, or closing and reopening
// the year. A key present with `undefined` clears that column.
export type PlanUpdate = Partial<
  Pick<PlanRow, 'lockOn' | 'method' | 'closedAt'> & {
    readonly closedByMemberId: string
  }
>

// What a line edit sets (AC-4, AC-6, AC-16). A key present with `undefined` clears that column.
export type LineUpdate = Partial<
  Pick<
    PlanLineRow,
    | 'kind'
    | 'classCode'
    | 'topic'
    | 'periodStart'
    | 'periodEnd'
    | 'purpose'
    | 'comment'
    | 'removedAt'
    | 'gapReason'
  >
>

// What withdrawing or confirming an execution sets (AC-8, AC-10); nothing else of it changes.
export type ExecutionUpdate = Partial<
  Pick<
    PlanExecutionRow,
    'teacherConfirmedAt' | 'withdrawnAt' | 'withdrawnReason'
  >
>

export type PlanChange = {
  readonly insertPlan?: NewPlan
  readonly insertLines?: readonly NewPlanLine[]
  readonly insertExecutions?: readonly NewPlanExecution[]
  // An edit of a stored row, written only while its version is still the one core read (AC-18).
  readonly updatePlan?: { readonly version: number; readonly set: PlanUpdate }
  readonly updateLines?: readonly {
    readonly id: string
    readonly version: number
    readonly set: LineUpdate
  }[]
  readonly updateExecutions?: readonly {
    readonly id: string
    readonly version: number
    readonly set: ExecutionUpdate
  }[]
  readonly events: readonly NewPlanEvent[]
}

// A change that writes nothing: a repeat of what is already stored.
export const emptyChange: PlanChange = { events: [] }

// Whom a line is about, as the line's rules read them (AC-3, AC-12).
export type PlanMember = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  // From the teacher card; none when no card was ever saved.
  readonly employmentStatus: EmploymentStatus | undefined
}

// A plan member with the dates that say when they worked at the school (issue 236).
export type PlanStaff = PlanMember & {
  readonly employedFrom: string | undefined
  readonly employedTo: string | undefined
  // The Oslo day the member was deactivated, if they are.
  readonly deactivatedOn: string | undefined
}

export type PlanError =
  | 'invalid_year'
  | 'plan_exists'
  | 'lock_outside_year'
  | 'lock_in_past'
  | 'plan_closed'
  | 'reason_required'
  | 'member_not_planned'
  | 'period_outside_year'
  | 'invalid_class'
  | 'line_removed'
  | 'line_left'
  | 'date_in_future'
  | 'date_outside_year'
  | 'co_present_invalid'
  | 'invalid_hospitering'
  | 'hospitering_counted'
  | 'stale'
  | 'plan_locked'
  | 'line_has_execution'
  | 'already_redacted'
  | 'not_redactable'
  | 'execution_withdrawn'
  | 'too_early'
  | 'gap_reason_required'
  | 'not_found'

const year = (now: Date) => Number(osloDay(now).slice(0, 4))

// The years "Lag årsplan" is offered for (AC-1): the current Oslo year, and the next one from
// 1 December (spec 0033, AC-7).
export function creatableYears(now: Date): readonly number[] {
  const today = osloDay(now)
  const current = year(now)
  return today.slice(5) >= nextYearFrom ? [current, current + 1] : [current]
}

// The lock date "Lag årsplan" suggests (AC-1): 15 January of the year, or a month from today
// when that is later, never past 31 December.
export function defaultLockOn(planYear: number, now: Date): string {
  const grace = addDays(osloDay(now), lockGraceDays)
  const earliest = `${planYear}-${defaultLockDay}`
  const day = grace > earliest ? grace : earliest
  const last = `${planYear}-12-31`
  return day > last ? last : day
}

// After the lock date every change to a line needs a reason (AC-4).
export function isLocked(plan: Pick<PlanRow, 'lockOn'>, now: Date): boolean {
  return osloDay(now) > plan.lockOn
}

export function isClosed(plan: Pick<PlanRow, 'closedAt'>): boolean {
  return plan.closedAt !== undefined
}

// Someone the plan has lines for (AC-2, AC-3, AC-14): a teacher or deputy lead who is not
// deactivated and has not left. Only they may get a new line.
export function isPlannedMember(m: Omit<PlanMember, 'id'>): boolean {
  return (planRoles as readonly MemberRole[]).includes(m.role) && !hasLeft(m)
}

// Someone a year's plan should have named (issue 236), for "Uten linje" and its printout. This
// year and later: a planned member whose card does not start after the year. A past year: a member
// in `planRoles` who worked there some time that year, by the teacher card's dates, or the day
// they were deactivated when the card has no end date; one who left with no date at all is left
// out, since nothing says they worked that year.
export function belongsInPlan(
  m: Omit<PlanStaff, 'id'>,
  year: number,
  today: string,
): boolean {
  if (!(planRoles as readonly MemberRole[]).includes(m.role)) return false
  if (m.employedFrom !== undefined && m.employedFrom > `${year}-12-31`) {
    return false
  }
  if (year >= Number(today.slice(0, 4))) return !hasLeft(m)
  const endedOn =
    m.employedTo ?? (m.status === 'deactivated' ? m.deactivatedOn : undefined)
  if (endedOn !== undefined) return endedOn >= `${year}-01-01`
  return !hasLeft(m)
}

// A line's teacher has left (AC-12): deactivated, or their card says `left`.
export function hasLeft(
  m: Pick<PlanMember, 'status' | 'employmentStatus'>,
): boolean {
  return m.status === 'deactivated' || m.employmentStatus === 'left'
}

// "Lag årsplan for <år>" (AC-1, AC-2). `exists` is whether the school already has a plan for the
// year; `lines` are the suggestions the faglig leder kept, each with the id the edge made for it.
// They never need a reason, whatever the lock date.
export function createPlan(
  input: Pick<CreatePlanForm, 'id' | 'year' | 'lockOn' | 'method'>,
  facts: {
    readonly exists: boolean
    readonly lines?: readonly (SuggestedLine & { readonly id: string })[]
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (!creatableYears(ctx.now).includes(input.year)) return err('invalid_year')
  if (facts.exists) return err('plan_exists')
  if (!inYear(input.year, input.lockOn)) return err('lock_outside_year')
  if (input.lockOn < osloDay(ctx.now)) return err('lock_in_past')
  // The method text gets its own event, so a redaction can remove it (AC-5).
  const events: NewPlanEvent[] = [
    { kind: 'plan_created', body: { year: input.year, lockOn: input.lockOn } },
  ]
  if (input.method) {
    events.push({
      kind: 'method_saved',
      body: { method: { from: null, to: input.method } },
    })
  }
  const lines: NewPlanLine[] = (facts.lines ?? [])
    .filter(
      (l) =>
        inYear(input.year, l.periodStart) && inYear(input.year, l.periodEnd),
    )
    .map((l) => ({
      id: l.id,
      planId: input.id,
      memberId: l.memberId,
      kind: l.kind,
      classCode: l.classCode,
      topic: l.topic,
      periodStart: l.periodStart,
      periodEnd: l.periodEnd,
      purpose: l.purpose,
      source: l.source,
      comment: undefined,
      addedOn: osloDay(ctx.now),
    }))
  for (const line of lines) {
    events.push({ kind: 'line_added', lineId: line.id, body: lineBody(line) })
  }
  return ok({
    insertPlan: {
      id: input.id,
      year: input.year,
      lockOn: input.lockOn,
      method: input.method,
    },
    ...(lines.length > 0 ? { insertLines: lines } : {}),
    events,
  })
}

// "Legg til linje" (AC-3, AC-4). `member` is the chosen teacher as stored (none when the school
// has no such member), `classOffered` whether the class is offered now.
export function addLine(
  plan: PlanRow,
  input: Omit<AddPlanLineForm, 'planId'>,
  facts: {
    readonly member: Omit<PlanMember, 'id'> | undefined
    readonly classOffered: boolean
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (!facts.member || !isPlannedMember(facts.member)) {
    return err('member_not_planned')
  }
  if (input.classCode !== undefined && !facts.classOffered) {
    return err('invalid_class')
  }
  const period = periodFromFields(input)
  const dates = period && periodDates(plan.year, period)
  if (!dates) return err('period_outside_year')
  const reason = isLocked(plan, ctx.now) ? input.reason : undefined
  if (isLocked(plan, ctx.now) && !reason) return err('reason_required')
  const line: NewPlanLine = {
    id: input.id,
    planId: plan.id,
    memberId: input.memberId,
    kind: input.kind,
    classCode: input.classCode,
    topic: input.topic,
    periodStart: dates.start,
    periodEnd: dates.end,
    purpose: input.purpose,
    source: 'by_hand',
    comment: input.comment,
    addedOn: osloDay(ctx.now),
  }
  return ok({
    insertLines: [line],
    events: [
      { kind: 'line_added', lineId: line.id, body: lineBody(line), reason },
    ],
  })
}

// A line as its `line_added` event keeps it: every field, nothing left out.
export function lineBody(line: NewPlanLine): Record<string, unknown> {
  return {
    memberId: line.memberId,
    kind: line.kind,
    classCode: line.classCode ?? null,
    topic: line.topic,
    periodStart: line.periodStart,
    periodEnd: line.periodEnd,
    purpose: line.purpose,
    source: line.source,
    comment: line.comment ?? null,
  }
}

// "Registrer gjennomført" (AC-7). `teacher` is the line's teacher as stored, and `coPresent` the
// member the line's class area names now: the only one who may be named present. A `lateReason`
// on a date after the line's period becomes the line's gap reason, with its own `gap_reason_set`
// (issue 236); on any other date it is ignored.
export function addExecution(
  plan: PlanRow,
  line: PlanLineRow,
  input: Omit<AddPlanExecutionForm, 'lineId'>,
  facts: {
    readonly teacher: Pick<PlanMember, 'status' | 'employmentStatus'>
    readonly coPresent: string | undefined
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (line.removedAt) return err('line_removed')
  if (hasLeft(facts.teacher)) return err('line_left')
  if (input.doneOn > osloDay(ctx.now)) return err('date_in_future')
  if (!inYear(plan.year, input.doneOn)) return err('date_outside_year')
  if (
    input.coPresentMemberId !== undefined &&
    input.coPresentMemberId !== facts.coPresent
  ) {
    return err('co_present_invalid')
  }
  const execution: NewPlanExecution = {
    id: input.id,
    lineId: line.id,
    doneOn: input.doneOn,
    method: input.method,
    hospiteringCaseId: undefined,
    note: input.note,
    performedByMemberId: ctx.actor,
    coPresentMemberId: input.coPresentMemberId,
  }
  const late =
    input.doneOn > line.periodEnd && !addedAfterPeriod(line)
      ? input.lateReason
      : undefined
  const reason =
    late !== undefined && late !== line.gapReason ? late : undefined
  return ok({
    insertExecutions: [execution],
    ...(reason !== undefined
      ? {
          updateLines: [
            { id: line.id, version: line.version, set: { gapReason: reason } },
          ],
        }
      : {}),
    events: [
      {
        kind: 'execution_added',
        lineId: line.id,
        executionId: execution.id,
        body: {
          doneOn: execution.doneOn,
          method: execution.method,
          note: execution.note,
          coPresentMemberId: execution.coPresentMemberId ?? null,
          hospiteringCaseId: null,
        },
      },
      ...(reason !== undefined
        ? [
            {
              kind: 'gap_reason_set' as const,
              lineId: line.id,
              body: { gapReason: { from: line.gapReason ?? null, to: reason } },
            },
          ]
        : []),
    ],
  })
}

// A hospitering as the plan's count reads it (AC-9): plain values from the case, read by the
// edge under the case's own visibility.
export type HospiteringToCount = {
  readonly id: string
  readonly type: string
  readonly category: string | undefined
  readonly stage: string
  readonly dueOn: string | undefined
  readonly observerIds: readonly string[]
  readonly observedId: string | undefined
}

// "Tell for årsplanen" (AC-9; spec 0026 AC-7): a closed `leader` hospitering, with the active
// faglig leder among its observers and the line's teacher observed, on its date inside the plan
// year, as one `lesson_observation` on the line, done on the case's date, with the note the
// faglig leder confirms. The second observer is named present when the line has a class and they
// hold its area now (`coPresent`), otherwise nobody, with no error. A case already counted on a
// line that is not withdrawn is `hospitering_counted`; anything else is `invalid_hospitering`.
export function countHospitering(
  plan: PlanRow,
  line: PlanLineRow,
  input: Omit<CountHospiteringForm, 'lineId'>,
  facts: {
    readonly hospitering: HospiteringToCount
    readonly activeLeaderId: string | undefined
    readonly counted: boolean
    readonly teacher: Pick<PlanMember, 'status' | 'employmentStatus'>
    readonly coPresent: string | undefined
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (line.removedAt) return err('line_removed')
  if (hasLeft(facts.teacher)) return err('line_left')
  const h = facts.hospitering
  const leader = facts.activeLeaderId
  if (
    h.type !== 'hospitering' ||
    h.category !== 'leader' ||
    h.stage !== 'closed' ||
    leader === undefined ||
    !h.observerIds.includes(leader) ||
    h.observedId !== line.memberId ||
    h.dueOn === undefined ||
    !inYear(plan.year, h.dueOn)
  ) {
    return err('invalid_hospitering')
  }
  if (facts.counted) return err('hospitering_counted')
  const second = h.observerIds.find((id) => id !== leader)
  const coPresent =
    second !== undefined &&
    line.classCode !== undefined &&
    second === facts.coPresent
      ? second
      : undefined
  const execution: NewPlanExecution = {
    id: input.id,
    lineId: line.id,
    doneOn: h.dueOn,
    method: 'lesson_observation',
    hospiteringCaseId: h.id,
    note: input.note,
    performedByMemberId: ctx.actor,
    coPresentMemberId: coPresent,
  }
  return ok({
    insertExecutions: [execution],
    events: [
      {
        kind: 'execution_added',
        lineId: line.id,
        executionId: execution.id,
        body: {
          doneOn: execution.doneOn,
          method: execution.method,
          note: execution.note,
          coPresentMemberId: execution.coPresentMemberId ?? null,
          hospiteringCaseId: h.id,
        },
      },
    ],
  })
}

export type LineStatus = 'removed' | 'done' | 'left' | 'overdue' | 'planned'

// An execution counts until it is withdrawn (AC-7, AC-8).
export function counts(e: Pick<PlanExecutionRow, 'withdrawnAt'>): boolean {
  return e.withdrawnAt === undefined
}

// A line's status (AC-12), first match wins: removed, done (work done before a teacher left still
// counts), left, overdue (its period ended before today, Oslo, and not before the line was added,
// spec 0033 AC-4), else planned. A closed plan has no overdue line.
export function lineStatus(
  line: Pick<PlanLineRow, 'removedAt' | 'periodEnd' | 'addedOn'>,
  executions: readonly Pick<PlanExecutionRow, 'withdrawnAt'>[],
  teacher: Pick<PlanMember, 'status' | 'employmentStatus'>,
  now: Date,
  plan?: Pick<PlanRow, 'closedAt'>,
): LineStatus {
  if (line.removedAt) return 'removed'
  if (executions.some(counts)) return 'done'
  if (hasLeft(teacher)) return 'left'
  if (
    !plan?.closedAt &&
    !addedAfterPeriod(line) &&
    isOverdue(line.periodEnd, now)
  )
    return 'overdue'
  return 'planned'
}

// A line added once its period had ended: a record of earlier work, never overdue (spec 0033,
// AC-4). The plan shows "Lagt inn etter perioden" instead of a countdown.
export function addedAfterPeriod(
  line: Pick<PlanLineRow, 'periodEnd' | 'addedOn'>,
): boolean {
  return line.periodEnd < line.addedOn
}

// The day a line was first carried out, when that was after its period (issue 236): the plan
// shows "Planlagt 1. halvår, gjennomført 24.10.2026" instead of a plain "Gjennomført". A line
// added after its period is a record of earlier work (spec 0033, AC-4), never late.
export function doneAfterPeriodOn(
  line: Pick<PlanLineRow, 'periodEnd' | 'addedOn'>,
  executions: readonly Pick<PlanExecutionRow, 'withdrawnAt' | 'doneOn'>[],
): string | undefined {
  if (addedAfterPeriod(line)) return undefined
  const first = executions
    .filter(counts)
    .map((e) => e.doneOn)
    .sort()[0]
  return first !== undefined && first > line.periodEnd ? first : undefined
}

// "<n> dager forsinket" (AC-12): the days since the line's due date, 0 when it is not late.
export function daysLate(periodEnd: string, now: Date): number {
  return Math.max(0, -daysLeft(periodEnd, now))
}

// "Status" on the plan page (AC-13), in the URL as these words. A line of a teacher who left
// shows only under `alle`; removed lines never show here.
export const planStatusFilters = [
  'alle',
  'forsinket',
  'ikke_gjennomfort',
  'gjennomfort',
] as const
export type PlanStatusFilter = (typeof planStatusFilters)[number]

export function matchesStatus(
  status: LineStatus,
  filter: PlanStatusFilter,
): boolean {
  switch (filter) {
    case 'alle':
      return status !== 'removed'
    case 'forsinket':
      return status === 'overdue'
    case 'ikke_gjennomfort':
      return status === 'planned' || status === 'overdue'
    case 'gjennomfort':
      return status === 'done'
  }
}

// The plan page's counts (AC-13): lines not removed, lines done (not executions), lines overdue.
export function planCounts(statuses: readonly LineStatus[]): {
  readonly lines: number
  readonly done: number
  readonly overdue: number
} {
  return {
    lines: statuses.filter((s) => s !== 'removed').length,
    done: statuses.filter((s) => s === 'done').length,
    overdue: statuses.filter((s) => s === 'overdue').length,
  }
}
