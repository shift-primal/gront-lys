import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { ClosePlanForm, ReopenPlanForm } from './forms.ts'
import {
  emptyChange,
  isClosed,
  type LineStatus,
  lineStatus,
  type NewPlanEvent,
  type PlanChange,
  type PlanCtx,
  type PlanError,
  type PlanExecutionRow,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
} from './plan.ts'
import { closeFrom } from './values.ts'

// Closing the year (spec 0025, milestone 4): "Avslutt året" with a reason for each line never
// carried out, and "Åpne året igjen". A closed plan refuses every write but the teacher's
// confirm, redaction and reopening (AC-16).

// "Avslutt året" is offered from 1 December of the plan year, Oslo (AC-16).
export function canClose(plan: Pick<PlanRow, 'year'>, now: Date): boolean {
  return osloDay(now) >= `${plan.year}-${closeFrom}`
}

// A line the close asks "Hvorfor ble den ikke gjennomført?" for: still planned or overdue. A line
// of a teacher who left, or a removed one, is listed as information only.
export function needsGapReason(status: LineStatus): boolean {
  return status === 'planned' || status === 'overdue'
}

// The refusal that names the lines still without a reason, so the dialog can say which.
export type GapReasonRefusal = {
  readonly ok: false
  readonly error: 'gap_reason_required'
  readonly lineIds: readonly string[]
}

// "Avslutt året" (AC-16). `lines` and `executions` are read under the plan's row lock, since
// adding a line or an execution does not bump the plan's version: a line still planned or overdue
// with no reason, sent or kept from an earlier close, is `gap_reason_required`, and a reason sent
// for a line that is by then done, left or removed is ignored. A reason that changes what the line
// holds writes `gap_reason_set`; then the plan is closed by the actor, now.
export function closePlan(
  plan: PlanRow,
  input: Pick<ClosePlanForm, 'expectedVersion' | 'gapReasons'>,
  facts: {
    readonly lines: readonly PlanLineRow[]
    readonly executions: readonly Pick<
      PlanExecutionRow,
      'lineId' | 'withdrawnAt'
    >[]
    readonly teachers: ReadonlyMap<
      string,
      Pick<PlanMember, 'status' | 'employmentStatus'>
    >
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> | GapReasonRefusal {
  if (isClosed(plan)) return err('plan_closed')
  if (input.expectedVersion !== plan.version) return err('stale')
  if (!canClose(plan, ctx.now)) return err('too_early')
  const sent = new Map(input.gapReasons.map((g) => [g.lineId, g.reason]))
  const open = facts.lines.filter((line) => {
    const teacher = facts.teachers.get(line.memberId) ?? {
      status: 'active',
      employmentStatus: undefined,
    }
    const executions = facts.executions.filter((e) => e.lineId === line.id)
    return needsGapReason(lineStatus(line, executions, teacher, ctx.now))
  })
  // A kept reason counts, also one a redaction replaced with "[Fjernet]": the leader may write a
  // new one, but the close does not ask for it again.
  const missing = open.filter((line) => !(sent.get(line.id) ?? line.gapReason))
  if (missing.length > 0) {
    return {
      ok: false,
      error: 'gap_reason_required',
      lineIds: missing.map((line) => line.id),
    }
  }
  const changed = open.flatMap((line) => {
    const to = sent.get(line.id)
    return to !== undefined && to !== line.gapReason ? [{ line, to }] : []
  })
  const events: NewPlanEvent[] = changed.map(({ line, to }) => ({
    kind: 'gap_reason_set',
    lineId: line.id,
    body: { gapReason: { from: line.gapReason ?? null, to } },
  }))
  events.push({ kind: 'plan_closed' })
  return ok({
    updatePlan: {
      version: plan.version,
      set: { closedAt: ctx.now, closedByMemberId: ctx.actor },
    },
    ...(changed.length > 0
      ? {
          updateLines: changed.map(({ line, to }) => ({
            id: line.id,
            version: line.version,
            set: { gapReason: to },
          })),
        }
      : {}),
    events,
  })
}

// "Åpne året igjen" (AC-16): always with a reason. The gap reasons stay on their lines, and the
// next close may change them. Reopening an open plan is an empty change.
export function reopenPlan(
  plan: PlanRow,
  input: Pick<ReopenPlanForm, 'expectedVersion' | 'reason'>,
  _ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (!isClosed(plan)) return ok(emptyChange)
  if (input.expectedVersion !== plan.version) return err('stale')
  if (!input.reason) return err('reason_required')
  return ok({
    updatePlan: {
      version: plan.version,
      set: { closedAt: undefined, closedByMemberId: undefined },
    },
    events: [{ kind: 'plan_reopened', reason: input.reason }],
  })
}
