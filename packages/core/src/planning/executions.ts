import { daysLeft } from '../cases/due.ts'
import { addDays, osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type {
  ConfirmPlanExecutionForm,
  WithdrawPlanExecutionForm,
} from './forms.ts'
import {
  counts,
  emptyChange,
  isClosed,
  type LineStatus,
  lineStatus,
  type PlanChange,
  type PlanCtx,
  type PlanError,
  type PlanExecutionRow,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
} from './plan.ts'
import { nextYearFrom } from './values.ts'

// The teacher's side of the plan and the warnings (spec 0025, milestone 3): withdrawing an
// execution, the teacher's confirm, and the Innboks counts. Each action returns what to write,
// or an empty change for a repeat, never writing anything itself.

// "Trekk tilbake" (AC-8): the execution stays on the line, struck through, and no longer counts.
// A second withdrawal is an empty change, whatever version it carries.
export function withdrawExecution(
  plan: PlanRow,
  execution: PlanExecutionRow,
  input: Pick<WithdrawPlanExecutionForm, 'expectedVersion' | 'reason'>,
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (execution.withdrawnAt) return ok(emptyChange)
  if (input.expectedVersion !== execution.version) return err('stale')
  if (!input.reason) return err('reason_required')
  return ok({
    updateExecutions: [
      {
        id: execution.id,
        version: execution.version,
        set: { withdrawnAt: ctx.now, withdrawnReason: input.reason },
      },
    ],
    events: [
      {
        kind: 'execution_withdrawn',
        lineId: execution.lineId,
        executionId: execution.id,
        reason: input.reason,
      },
    ],
  })
}

// "Bekreft at dette stemmer" (AC-10): only the line's own teacher, on an execution not withdrawn;
// confirming again is an empty change. Also on a closed plan, and the line counts without it.
export function confirmExecution(
  line: Pick<PlanLineRow, 'memberId'>,
  execution: PlanExecutionRow,
  input: Pick<ConfirmPlanExecutionForm, 'expectedVersion'>,
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (line.memberId !== ctx.actor) return err('not_found')
  if (execution.withdrawnAt) return err('execution_withdrawn')
  if (execution.teacherConfirmedAt) return ok(emptyChange)
  if (input.expectedVersion !== execution.version) return err('stale')
  return ok({
    updateExecutions: [
      {
        id: execution.id,
        version: execution.version,
        set: { teacherConfirmedAt: ctx.now },
      },
    ],
    events: [
      {
        kind: 'execution_confirmed',
        lineId: execution.lineId,
        executionId: execution.id,
      },
    ],
  })
}

// "Bekreft at dette stemmer" is offered (AC-10): counted and not yet confirmed.
export function awaitsConfirm(
  e: Pick<PlanExecutionRow, 'withdrawnAt' | 'teacherConfirmedAt'>,
): boolean {
  return counts(e) && e.teacherConfirmedAt === undefined
}

// The plan years Innboks counts (AC-15): this Oslo year and the one before, so a forgotten old
// plan is not counted forever.
export function summaryYears(now: Date): readonly number[] {
  const year = Number(osloDay(now).slice(0, 4))
  return [year - 1, year]
}

// "<n> linjer i årsplanen er forsinket" (AC-15): overdue lines, by `lineStatus`, in the plans of
// `summaryYears` that are not closed, and the oldest year that has one, for the link. Lines of a
// plan outside those years, or of a teacher not in `teachers`, are not counted.
export function overdueSummary(
  plans: readonly Pick<PlanRow, 'id' | 'year' | 'closedAt'>[],
  lines: readonly Pick<
    PlanLineRow,
    'id' | 'planId' | 'memberId' | 'removedAt' | 'periodEnd' | 'addedOn'
  >[],
  executions: readonly Pick<PlanExecutionRow, 'lineId' | 'withdrawnAt'>[],
  teachers: ReadonlyMap<
    string,
    Pick<PlanMember, 'status' | 'employmentStatus'>
  >,
  now: Date,
): { readonly count: number; readonly year: number | undefined } {
  const years = summaryYears(now)
  const open = new Map(
    plans
      .filter((p) => years.includes(p.year) && !isClosed(p))
      .map((p) => [p.id, p]),
  )
  const late = lines.flatMap((line) => {
    const plan = open.get(line.planId)
    const teacher = teachers.get(line.memberId)
    if (!plan || !teacher) return []
    const status: LineStatus = lineStatus(
      line,
      executions.filter((e) => e.lineId === line.id),
      teacher,
      now,
      plan,
    )
    return status === 'overdue' ? [plan.year] : []
  })
  return {
    count: late.length,
    year: late.length > 0 ? Math.min(...late) : undefined,
  }
}

// "Du har <n> gjennomføringer å bekrefte" (AC-15): the member's own executions awaiting their
// confirm, in plans for `summaryYears`, and the oldest such year, for the link.
export function toConfirmSummary(
  executions: readonly (Pick<
    PlanExecutionRow,
    'withdrawnAt' | 'teacherConfirmedAt'
  > & { readonly year: number })[],
  now: Date,
): { readonly count: number; readonly year: number | undefined } {
  const years = summaryYears(now)
  const waiting = executions
    .filter((e) => years.includes(e.year) && awaitsConfirm(e))
    .map((e) => e.year)
  return {
    count: waiting.length,
    year: waiting.length > 0 ? Math.min(...waiting) : undefined,
  }
}

// "<n> linjer i årsplanen innen <dato>" on I dag (spec 0034, AC-5): the `planned` lines of plans
// that are not closed, by the month they end in, for the months that end within `windowDays` Oslo
// days and not before today. Each month carries its plan's year, for the link.
export type UpcomingMonth = {
  readonly endOn: string
  readonly year: number
  readonly count: number
}

export function upcomingMonths(
  plans: readonly Pick<PlanRow, 'id' | 'year' | 'closedAt'>[],
  lines: readonly Pick<
    PlanLineRow,
    'id' | 'planId' | 'memberId' | 'removedAt' | 'periodEnd' | 'addedOn'
  >[],
  executions: readonly Pick<PlanExecutionRow, 'lineId' | 'withdrawnAt'>[],
  teachers: ReadonlyMap<
    string,
    Pick<PlanMember, 'status' | 'employmentStatus'>
  >,
  now: Date,
  windowDays: number,
): readonly UpcomingMonth[] {
  const open = new Map(plans.filter((p) => !isClosed(p)).map((p) => [p.id, p]))
  const months = new Map<string, UpcomingMonth>()
  for (const line of lines) {
    const plan = open.get(line.planId)
    const teacher = teachers.get(line.memberId)
    if (!plan || !teacher) continue
    const left = daysLeft(line.periodEnd, now)
    if (left < 0 || left > windowDays) continue
    const status = lineStatus(
      line,
      executions.filter((e) => e.lineId === line.id),
      teacher,
      now,
      plan,
    )
    if (status !== 'planned') continue
    const month = months.get(line.periodEnd)
    months.set(line.periodEnd, {
      endOn: line.periodEnd,
      year: plan.year,
      count: (month?.count ?? 0) + 1,
    })
  }
  return [...months.values()].sort((a, b) => (a.endOn < b.endOn ? -1 : 1))
}

// The faglig leder's plan dates on I dag (spec 0034, AC-3, AC-4): the lock date of every plan of
// this Oslo year and next that is open and not locked yet; this year's plan when it is missing
// and someone is in a plan role, with its grace day (the later of 31 January and 30 days after the
// school joined, a practice choice: the law sets no date); and next year's plan while it is
// missing, from the day it may be made (`nextYearFrom`), else that day itself.
export type PlanCalendar = {
  readonly locks: readonly { readonly year: number; readonly lockOn: string }[]
  readonly missing:
    | { readonly year: number; readonly graceOn: string }
    | undefined
  readonly next:
    | { readonly kind: 'from'; readonly year: number; readonly on: string }
    | { readonly kind: 'make'; readonly year: number; readonly on: string }
    | undefined
}

export function planCalendar(
  plans: readonly Pick<PlanRow, 'year' | 'lockOn' | 'closedAt'>[],
  facts: {
    readonly schoolJoinedOn: string
    readonly hasPlanMembers: boolean
  },
  now: Date,
): PlanCalendar {
  const today = osloDay(now)
  const year = Number(today.slice(0, 4))
  const has = (y: number) => plans.some((p) => p.year === y)
  const locks = plans
    .filter(
      (p) =>
        (p.year === year || p.year === year + 1) &&
        !isClosed(p) &&
        today < p.lockOn,
    )
    .map((p) => ({ year: p.year, lockOn: p.lockOn }))
    .sort((a, b) => (a.lockOn < b.lockOn ? -1 : 1))
  const january = `${year}-01-31`
  const joined = addDays(facts.schoolJoinedOn, 30)
  const missing =
    !has(year) && facts.hasPlanMembers
      ? { year, graceOn: joined > january ? joined : january }
      : undefined
  const from = `${year}-${nextYearFrom}`
  const next = has(year + 1)
    ? undefined
    : today < from
      ? { kind: 'from' as const, year: year + 1, on: from }
      : { kind: 'make' as const, year: year + 1, on: `${year}-12-31` }
  return { locks, missing, next }
}
