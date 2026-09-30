import { err, ok, type Result } from '../result.ts'
import type { MemberStatus } from '../tenancy/values.ts'
import type { CaseTypeDefinition, FieldRule } from './define.ts'
import { type CaseTypeRegistry, caseTypeOf } from './registry.ts'
import {
  type CaseEventBody,
  type CasePersonRole,
  type CaseStage,
  isFrozen,
  type Severity,
} from './values.ts'

export type Actor =
  | { readonly kind: 'member'; readonly memberId: string }
  | { readonly kind: 'system' }

export type CaseContext = {
  readonly now: Date
  readonly actor: Actor
  // Defaults to `caseTypes`; a test passes its own registry.
  readonly types?: CaseTypeRegistry
}

export type CaseRow = {
  readonly id: string
  readonly type: string
  readonly number: number
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  readonly severity: Severity | undefined
  readonly ownerMemberId: string
  readonly classCode: string | undefined
  readonly dueOn: string | undefined
  readonly closedAt: Date | undefined
  readonly version: number
}

export type CasePerson = {
  readonly memberId: string
  readonly role: CasePersonRole
}

export type CaseSection = {
  readonly key: string
  readonly content: Record<string, unknown>
  readonly version: number
}

export type CaseState = {
  readonly case: CaseRow
  readonly sections: readonly CaseSection[]
  readonly people: readonly CasePerson[]
}

export type NewCase = Omit<CaseRow, 'number' | 'closedAt' | 'version'>

// A key left out keeps its column; a key set to `undefined` sets it to null.
export type CasePatch = {
  readonly [K in
    | 'title'
    | 'stage'
    | 'step'
    | 'severity'
    | 'ownerMemberId'
    | 'classCode'
    | 'dueOn'
    | 'closedAt']?: CaseRow[K]
}

export type NewCaseEvent = CaseEventBody & {
  // Set for notes and entries: the id the form made, so a repeat is recognised.
  readonly id?: string
  readonly actor: Actor
  readonly sectionKey?: string
  readonly reason?: string
  readonly correctsEventId?: string
}

// The writes one action asks for. Core never writes; applyCaseChange in @gront-lys/db does.
export type CaseChange = {
  readonly insert?: NewCase
  readonly patch?: {
    readonly expectedVersion: number
    readonly values: CasePatch
  }
  readonly section?: {
    readonly key: string
    readonly content: Record<string, unknown>
    // Undefined for the first save of a section.
    readonly expectedVersion: number | undefined
  }
  readonly addPeople?: readonly CasePerson[]
  readonly removePeople?: readonly CasePerson[]
  readonly events: readonly NewCaseEvent[]
}

export type CaseError =
  | 'field_required'
  | 'field_not_allowed'
  | 'no_owner'
  | 'owner_not_active'
  | 'invalid_transition'
  | 'reason_required'
  | 'case_frozen'

function typeOf(key: string, ctx: CaseContext): CaseTypeDefinition {
  return caseTypeOf(key, ctx.types)
}

// Blank counts as missing.
function reasonOf(reason: string | undefined): string | undefined {
  return reason?.trim() || undefined
}

function fieldProblem(
  rule: FieldRule,
  value: unknown,
): 'field_required' | 'field_not_allowed' | undefined {
  if (rule === 'required' && value === undefined) return 'field_required'
  if (rule === 'absent' && value !== undefined) return 'field_not_allowed'
  return undefined
}

export type CreateCaseInput = {
  // Made by the edge when the form opens, so a repeated submit finds the first case.
  readonly id: string
  readonly type: string
  readonly title: string
  readonly ownerMemberId?: string
  // The owner's status, read by the edge; absent when it found no such member.
  readonly owner?: { readonly status: MemberStatus }
  readonly reporterMemberId?: string
  readonly severity?: Severity
  readonly classCode?: string
  readonly dueOn?: string
  // The school's active faglig leder, read by the edge.
  readonly activeLeaderId?: string
}

export function createCase(
  input: CreateCaseInput,
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const def = typeOf(input.type, ctx)
  const problem =
    fieldProblem(def.fields.severity, input.severity) ??
    fieldProblem(def.fields.class, input.classCode) ??
    fieldProblem(def.fields.due, input.dueOn)
  if (problem) return err(problem)

  // The leader and the reporter are active by construction (withSchool admits only active members).
  const ownerMemberId =
    input.ownerMemberId ?? input.activeLeaderId ?? input.reporterMemberId
  if (!ownerMemberId) return err('no_owner')
  if (input.ownerMemberId && input.owner?.status !== 'active') {
    return err('owner_not_active')
  }

  const step = def.initialStep
  return ok({
    insert: {
      id: input.id,
      type: def.key,
      title: input.title,
      stage: stageOf(def, step),
      step,
      severity: input.severity,
      ownerMemberId,
      classCode: input.classCode,
      dueOn: input.dueOn,
    },
    addPeople: input.reporterMemberId
      ? [{ memberId: input.reporterMemberId, role: 'reporter' }]
      : [],
    events: [
      {
        kind: 'created',
        actor: ctx.actor,
        body: {
          title: input.title,
          step,
          severity: input.severity,
          classCode: input.classCode,
          dueOn: input.dueOn,
          ownerMemberId,
        },
      },
    ],
  })
}

function stageOf(def: CaseTypeDefinition, step: string): CaseStage {
  const found = def.steps[step]
  if (!found) throw new Error(`Unknown step ${step} in ${def.key}`)
  return found.stage
}

export function changeStep(
  state: CaseState,
  input: {
    readonly to: string
    readonly expectedVersion: number
    readonly reason?: string
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  const def = typeOf(current.type, ctx)
  if (!def.steps[current.step]?.next.includes(input.to)) {
    return err('invalid_transition')
  }
  const reason = reasonOf(input.reason)
  const needsReason = def.reasonRequired.some(
    (m) => m.from === current.step && m.to === input.to,
  )
  if (needsReason && !reason) return err('reason_required')

  const stage = stageOf(def, input.to)
  const closing = stage === 'closed'
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: closing
        ? { step: input.to, stage, closedAt: ctx.now }
        : { step: input.to, stage },
    },
    events: [
      {
        kind: closing ? 'closed' : 'step_changed',
        actor: ctx.actor,
        reason,
        body: { from: current.step, to: input.to },
      },
    ],
  })
}

function cancelledStep(def: CaseTypeDefinition): string {
  const found = Object.entries(def.steps).find(
    ([, s]) => s.stage === 'cancelled',
  )
  if (!found) throw new Error(`${def.key} has no cancelled step`)
  return found[0]
}

export function cancel(
  state: CaseState,
  input: { readonly expectedVersion: number; readonly reason?: string },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  const reason = reasonOf(input.reason)
  if (!reason) return err('reason_required')
  const step = cancelledStep(typeOf(current.type, ctx))
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: { step, stage: 'cancelled', closedAt: ctx.now },
    },
    events: [
      {
        kind: 'cancelled',
        actor: ctx.actor,
        reason,
        body: { from: current.step, to: step },
      },
    ],
  })
}

export function reopen(
  state: CaseState,
  input: { readonly expectedVersion: number; readonly reason?: string },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (!isFrozen(current.stage)) return err('invalid_transition')
  const reason = reasonOf(input.reason)
  if (!reason) return err('reason_required')
  const def = typeOf(current.type, ctx)
  const step = def.reopenStep
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: { step, stage: stageOf(def, step), closedAt: undefined },
    },
    events: [
      {
        kind: 'reopened',
        actor: ctx.actor,
        reason,
        body: { from: current.step, to: step },
      },
    ],
  })
}

// `null` clears a field, a key left out keeps it (this input only: null at the boundary).
export type ChangeFieldsInput = {
  readonly expectedVersion: number
  readonly title?: string
  readonly severity?: Severity | null
  readonly ownerMemberId?: string
  // The new owner's status, read by the edge; absent when it found no such member.
  readonly owner?: { readonly status: MemberStatus }
  readonly classCode?: string | null
  readonly dueOn?: string | null
  // Needed when a set due date moves or is cleared.
  readonly reason?: string
}

type FieldTarget<T> =
  | { readonly changed: false }
  | {
      readonly changed: true
      readonly from: T | undefined
      readonly to: T | undefined
    }

function target<T>(
  value: T | null | undefined,
  from: T | undefined,
): FieldTarget<T> {
  if (value === undefined) return { changed: false }
  const to = value ?? undefined
  return to === from ? { changed: false } : { changed: true, from, to }
}

export function changeFields(
  state: CaseState,
  input: ChangeFieldsInput,
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  const def = typeOf(current.type, ctx)
  const title = target(input.title, current.title)
  const severity = target(input.severity, current.severity)
  const classCode = target(input.classCode, current.classCode)
  const due = target(input.dueOn, current.dueOn)
  const owner = target(input.ownerMemberId, current.ownerMemberId)

  const problem =
    (severity.changed && fieldProblem(def.fields.severity, severity.to)) ||
    (classCode.changed && fieldProblem(def.fields.class, classCode.to)) ||
    (due.changed && fieldProblem(def.fields.due, due.to))
  if (problem) return err(problem)
  if (owner.changed && input.owner?.status !== 'active') {
    return err('owner_not_active')
  }
  const dueMoved = due.changed && due.from !== undefined
  const reason = reasonOf(input.reason)
  if (dueMoved && !reason) return err('reason_required')

  const actor = ctx.actor
  const events: readonly NewCaseEvent[] = [
    ...(title.changed && title.from !== undefined && title.to !== undefined
      ? [
          {
            kind: 'title_changed',
            actor,
            body: { from: title.from, to: title.to },
          } as const,
        ]
      : []),
    ...(severity.changed
      ? [
          {
            kind: 'severity_changed',
            actor,
            body: { from: severity.from, to: severity.to },
          } as const,
        ]
      : []),
    ...(owner.changed && owner.from !== undefined && owner.to !== undefined
      ? [
          {
            kind: 'owner_changed',
            actor,
            body: { from: owner.from, to: owner.to },
          } as const,
        ]
      : []),
    ...(classCode.changed
      ? [
          {
            kind: 'class_changed',
            actor,
            body: { from: classCode.from, to: classCode.to },
          } as const,
        ]
      : []),
    ...(due.changed
      ? [
          dueMoved
            ? ({
                kind: 'due_changed',
                actor,
                reason,
                body: { from: due.from, to: due.to },
              } as const)
            : ({ kind: 'due_set', actor, body: { to: due.to } } as const),
        ]
      : []),
  ]
  if (events.length === 0) return ok({ events: [] })

  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: {
        ...(title.changed ? { title: title.to } : {}),
        ...(severity.changed ? { severity: severity.to } : {}),
        ...(owner.changed ? { ownerMemberId: owner.to } : {}),
        ...(classCode.changed ? { classCode: classCode.to } : {}),
        ...(due.changed ? { dueOn: due.to } : {}),
      },
    },
    events,
  })
}

export function isEmptyChange(change: CaseChange): boolean {
  return (
    !change.insert &&
    !change.patch &&
    !change.section &&
    !change.addPeople?.length &&
    !change.removePeople?.length &&
    change.events.length === 0
  )
}
