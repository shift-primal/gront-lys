import { osloDay } from '../oslo.ts'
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
