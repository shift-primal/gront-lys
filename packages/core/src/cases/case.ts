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
