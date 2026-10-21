import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type {
  ChangePlanLineForm,
  MovePlanLockForm,
  RedactPlanEventForm,
  RemovePlanLineForm,
  SavePlanMethodForm,
} from './forms.ts'
import { periodFromFields } from './forms.ts'
import { inYear, periodDates } from './period.ts'
import {
  counts,
  emptyChange,
  isClosed,
  isLocked,
  type LineUpdate,
  type PlanChange,
  type PlanCtx,
  type PlanError,
  type PlanExecutionRow,
  type PlanLineRow,
  type PlanRow,
} from './plan.ts'
import { type PlanEventKind, redactablePlanEventKinds } from './values.ts'

// Changing a plan after it is made (spec 0025, milestone 2): the lock date, the method text,
// changing and removing a line, and redacting a history line. Each returns what to write, or an
// empty change when nothing would change, never writing anything itself.

// After the lock date a change needs a reason (AC-4); before it a reason is not kept.
function reasonFor(
  plan: PlanRow,
  reason: string | undefined,
  ctx: PlanCtx,
): Result<string | undefined, PlanError> {
  if (!isLocked(plan, ctx.now)) return ok(undefined)
  return reason ? ok(reason) : err('reason_required')
}

// "Endre låsedato" (AC-4): only before the lock date has passed, to a day inside the year that
// is not before today.
export function moveLock(
  plan: PlanRow,
  input: Pick<MovePlanLockForm, 'expectedVersion' | 'lockOn'>,
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (input.expectedVersion !== plan.version) return err('stale')
  if (isLocked(plan, ctx.now)) return err('plan_locked')
  if (!inYear(plan.year, input.lockOn)) return err('lock_outside_year')
  if (input.lockOn < osloDay(ctx.now)) return err('lock_in_past')
  if (input.lockOn === plan.lockOn) return ok(emptyChange)
  return ok({
    updatePlan: { version: plan.version, set: { lockOn: input.lockOn } },
    events: [
      {
        kind: 'lock_moved',
        body: { lockOn: { from: plan.lockOn, to: input.lockOn } },
      },
    ],
  })
}

// "Slik gjennomføres veiledning og kontroll" (AC-4): part of the plan, so after the lock date it
// needs a reason like a line does.
export function savePlanMethod(
  plan: PlanRow,
  input: Pick<SavePlanMethodForm, 'expectedVersion' | 'method' | 'reason'>,
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (input.expectedVersion !== plan.version) return err('stale')
  if (input.method === plan.method) return ok(emptyChange)
  const reason = reasonFor(plan, input.reason, ctx)
  if (!reason.ok) return reason
  return ok({
    updatePlan: { version: plan.version, set: { method: input.method } },
    events: [
      {
        kind: 'method_saved',
        body: { method: { from: plan.method ?? null, to: input.method } },
        reason: reason.value,
      },
    ],
  })
}

// The fields "Endre linje" may change, in the order the history lists them.
const changeable = [
  'kind',
  'classCode',
  'topic',
  'periodStart',
  'periodEnd',
  'purpose',
  'comment',
] as const satisfies readonly (keyof LineUpdate)[]

// "Endre linje" (AC-4, AC-6): any field but the teacher, also on a line with executions; the
// history keeps the old values as `{ from, to }` per changed field. `classOffered` is whether the
// chosen class is offered now; a class no longer offered may stay on the line it is on.
export function changeLine(
  plan: PlanRow,
  line: PlanLineRow,
  input: Omit<ChangePlanLineForm, 'lineId'>,
  facts: { readonly classOffered: boolean },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (line.removedAt) return err('line_removed')
  if (input.expectedVersion !== line.version) return err('stale')
  if (
    input.classCode !== undefined &&
    input.classCode !== line.classCode &&
    !facts.classOffered
  ) {
    return err('invalid_class')
  }
  const period = periodFromFields(input)
  const dates = period && periodDates(plan.year, period)
  if (!dates) return err('period_outside_year')
  const next = {
    kind: input.kind,
    classCode: input.classCode,
    topic: input.topic,
    periodStart: dates.start,
    periodEnd: dates.end,
    purpose: input.purpose,
    comment: input.comment,
  }
  // The period is one field: when either end moves, the history keeps both, so it can say
  // which period the line had and has.
  const moved = changeable.filter((key) => next[key] !== line[key])
  const changed =
    moved.includes('periodStart') || moved.includes('periodEnd')
      ? changeable.filter(
          (key) =>
            moved.includes(key) || key === 'periodStart' || key === 'periodEnd',
        )
      : moved
  if (changed.length === 0) return ok(emptyChange)
  const reason = reasonFor(plan, input.reason, ctx)
  if (!reason.ok) return reason
  const set: LineUpdate = Object.fromEntries(
    changed.map((key) => [key, next[key]]),
  )
  const body = Object.fromEntries(
    changed.map((key) => [
      key,
      { from: line[key] ?? null, to: next[key] ?? null },
    ]),
  )
  return ok({
    updateLines: [{ id: line.id, version: line.version, set }],
    events: [
      { kind: 'line_changed', lineId: line.id, body, reason: reason.value },
    ],
  })
}

// "Fjern linje" (AC-6): the line stays, under "Fjernede linjer", and is never restored. A line
// something counts on is withdrawn first.
export function removeLine(
  plan: PlanRow,
  line: PlanLineRow,
  input: Pick<RemovePlanLineForm, 'expectedVersion' | 'reason'>,
  facts: {
    readonly executions: readonly Pick<PlanExecutionRow, 'withdrawnAt'>[]
  },
  ctx: PlanCtx,
): Result<PlanChange, PlanError> {
  if (isClosed(plan)) return err('plan_closed')
  if (line.removedAt) return err('line_removed')
  if (input.expectedVersion !== line.version) return err('stale')
  if (facts.executions.some(counts)) return err('line_has_execution')
  const reason = reasonFor(plan, input.reason, ctx)
  if (!reason.ok) return reason
  return ok({
    updateLines: [
      { id: line.id, version: line.version, set: { removedAt: ctx.now } },
    ],
    events: [{ kind: 'line_removed', lineId: line.id, reason: reason.value }],
  })
}

// A history line as redaction reads it.
export type PlanEventRow = {
  readonly id: string
  readonly kind: PlanEventKind
  readonly body: Readonly<Record<string, unknown>> | undefined
  readonly reason: string | undefined
  readonly redactedAt: Date | undefined
}

// The body keys that hold free text, as the events write them.
const textKeys = ['topic', 'comment', 'note', 'method', 'gapReason'] as const

const isRedactableKind = (kind: PlanEventKind) =>
  (redactablePlanEventKinds as readonly PlanEventKind[]).includes(kind)

// Whether "Fjern innhold" is offered on a history line (AC-5): a kind that may carry free text,
// not yet redacted, that holds some: a reason, or a text field in its body.
export function hasFreeText(event: PlanEventRow): boolean {
  if (event.redactedAt || !isRedactableKind(event.kind)) return false
  if (event.reason) return true
  const body = event.body ?? {}
  return textKeys.some((key) => {
    const value = body[key]
    if (typeof value === 'string') return value !== ''
    if (typeof value === 'object' && value !== null) {
      const { from, to } = value as { from?: unknown; to?: unknown }
      return typeof from === 'string' || typeof to === 'string'
    }
    return false
  })
}

// "Fjern innhold" (AC-5): the check before `app_redact_plan_event` clears the event and the live
// text it carried. Allowed on a closed plan too (AC-16).
export function redactPlanEvent(
  event: PlanEventRow,
  input: Pick<RedactPlanEventForm, 'reason'>,
): Result<{ readonly reason: string }, PlanError> {
  if (event.redactedAt) return err('already_redacted')
  if (!hasFreeText(event)) return err('not_redactable')
  return ok({ reason: input.reason })
}
