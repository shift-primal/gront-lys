import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { DeputyArea, MemberRole, MemberStatus } from '../tenancy/values.ts'
import {
  type CaseTypeDefinition,
  type FieldRule,
  type SectionContents,
  type StepFacts,
  stepRoles,
} from './define.ts'
import { type CaseTypeRegistry, caseTypeOf } from './registry.ts'
import type { CaseTrail } from './trail.ts'
import {
  type Audience,
  type CaseEventBody,
  type CaseEventKind,
  type CaseLinkKind,
  type CasePersonRole,
  type CaseStage,
  caseTitleSchema,
  isFrozen,
  noteTextSchema,
  redactableKinds,
  type SectionKind,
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
  // The title of a type whose title is derived (spec 0021, AC-2), built by the edge, since the
  // words live there: the case as a change leaves it in, its title out (issue 164). Without it a
  // derived title stays as it was made.
  readonly derivedTitle?: (input: DerivedTitleInput) => string | undefined
}

export type DerivedTitleInput = {
  readonly type: string
  readonly category: string | undefined
  readonly classCode: string | undefined
  readonly sections: SectionContents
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
  // One of the type's `categories` (spec 0018), or none.
  readonly category: string | undefined
  readonly closedAt: Date | undefined
  readonly audience: Audience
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
  // The deputy area of the case's class, if any (spec 0004).
  readonly area: DeputyArea | undefined
  readonly sections: readonly CaseSection[]
  readonly people: readonly CasePerson[]
  // Where the case has been, folded from its timeline by the edge (`caseTrail`, spec 0021 AC-7);
  // loaded for a type that reads it (`readsTrail`), which then needs it.
  readonly trail?: CaseTrail
}

// Whether a type's rules read the case's `trail` (spec 0021, AC-7): saves since a step was entered,
// or the step a frozen case left, for its `stepMovers` and its reopen step.
export function readsTrail(
  def: Pick<CaseTypeDefinition, 'sectionRequiredSinceEntry' | 'stepMovers'>,
): boolean {
  return def.sectionRequiredSinceEntry === true || def.stepMovers !== undefined
}

function trailOf(def: CaseTypeDefinition, state: CaseState): CaseTrail {
  // A rule that skipped the trail would pass a check it never ran, so that is a bug.
  if (!state.trail) throw new Error(`${def.key} needs the case's trail`)
  return state.trail
}

export type NewCase = Omit<CaseRow, 'number' | 'closedAt' | 'version'>

// A key left out keeps its column; a nullable key set to `undefined` sets it to null, and a not
// null one (title, stage, step, owner, audience) set to `undefined` keeps its column too.
export type CasePatch = {
  readonly [K in
    | 'title'
    | 'stage'
    | 'step'
    | 'severity'
    | 'ownerMemberId'
    | 'classCode'
    | 'dueOn'
    | 'category'
    | 'closedAt'
    | 'audience']?: CaseRow[K]
}

export type NewCaseEvent = CaseEventBody & {
  // Set for notes and entries: the id the form made, so a repeat is recognised.
  readonly id?: string
  readonly actor: Actor
  readonly sectionKey?: string
  readonly reason?: string
  readonly correctsEventId?: string
}

// A timeline event as read back. A redacted one has lost its text but keeps its place.
export type CaseEvent = {
  readonly id: string
  readonly caseId: string
  readonly createdAt: Date
  readonly kind: CaseEventKind
  readonly actor: Actor
  readonly sectionKey: string | undefined
  readonly reason: string | undefined
  readonly body: Record<string, unknown> | undefined
  readonly correctsEventId: string | undefined
  readonly redaction:
    | {
        readonly at: Date
        readonly byMemberId: string
        readonly reason: string
      }
    | undefined
}

// The writes one action asks for. Core never writes; applyCaseChange in @gront-lys/db does.
export type CaseChange = {
  readonly insert?: NewCase
  readonly patch?: {
    readonly expectedVersion: number
    readonly values: CasePatch
  }
  // Document section saves, each against its own version; one key at most once. A create may
  // save several (a meeting's plan and agenda, spec 0020 AC-3).
  readonly sections?: readonly SectionWrite[]
  readonly addPeople?: readonly CasePerson[]
  readonly removePeople?: readonly CasePerson[]
  readonly events: readonly NewCaseEvent[]
  // Links to other cases, each with the `link_added` it writes on both ends (spec 0019, AC-9).
  // Written after the case and its people; a link event never bumps a case's version.
  readonly links?: readonly CaseLinkChange[]
}

// One document section save: the full content and the version the form loaded.
export type SectionWrite = {
  readonly key: string
  readonly content: Record<string, unknown>
  // Undefined for the first save of a section.
  readonly expectedVersion: number | undefined
}

// One link and its two events: `link_added` on each case, naming the other.
export type CaseLinkChange = {
  readonly fromCaseId: string
  readonly toCaseId: string
  readonly kind: CaseLinkKind
  // The root of the meeting decision a follow up was made from (spec 0020, AC-9).
  readonly sourceEventId?: string
  readonly events: readonly (NewCaseEvent & { readonly caseId: string })[]
}

export type CaseError =
  | 'field_required'
  | 'field_not_allowed'
  | 'no_owner'
  | 'owner_not_active'
  | 'invalid_transition'
  | 'reason_required'
  | 'section_required'
  | 'case_frozen'
  | 'invalid_content'
  | 'unknown_section'
  | 'wrong_section_kind'
  | 'invalid_correction'
  | 'role_not_allowed'
  | 'member_not_found'
  | 'person_not_found'
  | 'reporter_fixed'
  | 'not_shareable'
  | 'invalid_share'
  | 'invalid_category'
  | 'date_in_future'
  | 'due_in_past'
  | 'controller_is_owner'
  | 'invalid_link'
  // A meeting needs at least one participant besides its organiser (spec 0020, AC-3).
  | 'participant_required'
  // A meeting dated after today is not held yet (spec 0020, AC-7).
  | 'meeting_in_future'
  // A meeting closes only once every decision that needs a follow up has one (AC-10).
  | 'decisions_open'
  // A follow up's decision is no decision of its meeting, or has its follow up (AC-9).
  | 'invalid_source'
  // The category is one the owner's role may not create (AC-2): take over the owner first.
  | 'owner_category_mismatch'
  // A TEA deviation's elevnummer is 1 to 9 digits, never a name or a fødselsnummer (spec 0021,
  // AC-2).
  | 'student_reference_invalid'
  // A date before the training it is about (spec 0021, AC-2, AC-4).
  | 'date_before_training'
  // A TSK date on training that was never reported (spec 0021, AC-2, AC-6).
  | 'tsk_date_not_allowed'
  // A section written at a step its `sectionSteps` does not list (spec 0021, AC-4).
  | 'section_closed'
  // The triage found no TEA error, so the case is cancelled, not moved on (spec 0021, AC-7).
  | 'triage_not_tea'
  // The check in TEA found it still wrong, so the case goes back to correcting (spec 0021, AC-7).
  | 'verification_failed'
  // A hospitering dated after today has not happened yet (spec 0026, AC-5).
  | 'hospitering_in_future'
  // A hospitering's observer and observed (spec 0026, AC-2, AC-4, AC-11).
  | 'observer_required'
  | 'observed_required'
  | 'same_person'
  // A teacher plans a hospitering they observe or are observed in (AC-2).
  | 'creator_not_involved'
  // A hospitering counted on a plan line keeps its date (AC-5, spec 0025 AC-9).
  | 'hospitering_counted'

function typeOf(key: string, ctx: CaseContext): CaseTypeDefinition {
  return caseTypeOf(key, ctx.types)
}

// Blank counts as missing.
function reasonOf(reason: string | undefined): string | undefined {
  return reason?.trim() || undefined
}

// A category the type does not list (spec 0018, AC-1).
function categoryProblem(
  def: CaseTypeDefinition,
  category: string | undefined,
): 'invalid_category' | undefined {
  return category !== undefined && !def.categories.includes(category)
    ? 'invalid_category'
    : undefined
}

// A derived field (spec 0021, AC-5) is never typed, so a value for it is refused like an absent
// one.
function fieldProblem(
  rule: FieldRule,
  value: unknown,
): 'field_required' | 'field_not_allowed' | undefined {
  if (rule === 'required' && value === undefined) return 'field_required'
  if ((rule === 'absent' || rule === 'derived') && value !== undefined) {
    return 'field_not_allowed'
  }
  return undefined
}

// The saved document sections by key, with a change's writes on top.
function contentsOf(
  sections: readonly Pick<CaseSection, 'key' | 'content'>[],
  writes: readonly Pick<SectionWrite, 'key' | 'content'>[] = [],
): SectionContents {
  return Object.fromEntries(
    [...sections, ...writes].map((s) => [s.key, s.content]),
  )
}

// The due date a type with a derived due (spec 0021, AC-5) has for this category and these
// sections; none for any other type.
function derivedDueOf(
  def: CaseTypeDefinition,
  input: {
    readonly category: string | undefined
    readonly sections: SectionContents
  },
): string | undefined {
  return def.fields.due === 'derived' ? def.derivedDue?.(input) : undefined
}

// Re-derives the due date in the same change (spec 0021, AC-5) after a section save, a category
// change or a field change on a type whose due is derived: the case as the change leaves it, its
// due date from `derivedDue`, and when that differs a `dueOn` patch with `due_set` (from none) or
// `due_changed`, each marked `derived: true` in its body and carrying no reason; a `due_changed`
// that clears it also carries the type's `derivedDueEnd` as `ended` (issue 237). The patch bumps
// the case version like any change; a change that already patches keeps its expected version.
function withDerivedDue(
  def: CaseTypeDefinition,
  state: CaseState,
  change: CaseChange,
  ctx: CaseContext,
): CaseChange {
  if (def.fields.due !== 'derived' || change.insert) return change
  const values = change.patch?.values ?? {}
  const category = 'category' in values ? values.category : state.case.category
  const input = {
    category,
    sections: contentsOf(state.sections, change.sections),
  }
  const due = derivedDueOf(def, input)
  const current = 'dueOn' in values ? values.dueOn : state.case.dueOn
  if (due === current) return change
  const ended =
    due === undefined && def.derivedDueEnd
      ? { ended: def.derivedDueEnd(input) }
      : {}
  const event: NewCaseEvent =
    current === undefined
      ? { kind: 'due_set', actor: ctx.actor, body: { to: due, derived: true } }
      : {
          kind: 'due_changed',
          actor: ctx.actor,
          body: { from: current, to: due, derived: true, ...ended },
        }
  return {
    ...change,
    patch: {
      expectedVersion: change.patch?.expectedVersion ?? state.case.version,
      values: { ...values, dueOn: due },
    },
    events: [...change.events, event],
  }
}

// Rebuilds a derived title in the same change (spec 0021, AC-2; issue 164): after a section save
// or a field change, the title of the case as the change leaves it, and when that differs a
// `title` patch. No event of its own: the category, class or section event that moved it is the
// record. A change that already patches keeps its expected version.
function withDerivedTitle(
  def: CaseTypeDefinition,
  state: CaseState,
  change: CaseChange,
  ctx: CaseContext,
): CaseChange {
  if (def.fields.title !== 'derived' || change.insert || !ctx.derivedTitle) {
    return change
  }
  const values = change.patch?.values ?? {}
  const title = ctx.derivedTitle({
    type: def.key,
    category: 'category' in values ? values.category : state.case.category,
    classCode: 'classCode' in values ? values.classCode : state.case.classCode,
    sections: contentsOf(state.sections, change.sections),
  })
  if (title === undefined || title === state.case.title) return change
  return {
    ...change,
    patch: {
      expectedVersion: change.patch?.expectedVersion ?? state.case.version,
      values: { ...values, title },
    },
  }
}

// The fields a type derives, due date and title, re-derived for one change.
function withDerived(
  def: CaseTypeDefinition,
  state: CaseState,
  change: CaseChange,
  ctx: CaseContext,
): CaseChange {
  return withDerivedTitle(
    def,
    state,
    withDerivedDue(def, state, change, ctx),
    ctx,
  )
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
  readonly category?: string
  // The school's active faglig leder, read by the edge.
  readonly activeLeaderId?: string
  // Defaults to the type's `defaultAudience`; who may pick another is `can`'s call.
  readonly audience?: Audience
  // Document sections saved with the case (spec 0021, AC-2: a TEA deviation's `report`), each
  // through the section's schema, `sectionSteps` and the type's `deriveSection`, as a save would.
  // They count for a derived due date.
  readonly sections?: readonly {
    readonly key: string
    readonly content: unknown
  }[]
}

export function createCase(
  input: CreateCaseInput,
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const def = typeOf(input.type, ctx)
  const problem =
    fieldProblem(def.fields.severity, input.severity) ??
    fieldProblem(def.fields.class, input.classCode) ??
    fieldProblem(def.fields.due, input.dueOn) ??
    fieldProblem(def.fields.category, input.category) ??
    categoryProblem(def, input.category)
  if (problem) return err(problem)
  // A derived title is built by the edge (spec 0021, AC-2); core checks it as any title.
  if (
    def.fields.title === 'derived' &&
    !caseTitleSchema.safeParse(input.title).success
  ) {
    return err('invalid_content')
  }
  // Before today in Europe/Oslo by the server's clock, for a type that says so (spec 0019, AC-2).
  if (
    def.refusePastDue === true &&
    input.dueOn !== undefined &&
    input.dueOn < osloDay(ctx.now)
  ) {
    return err('due_in_past')
  }

  // The leader and the reporter are active by construction (withSchool admits only active members).
  const ownerMemberId = input.ownerMemberId ?? defaultOwnerOf(def, input)
  if (!ownerMemberId) return err('no_owner')
  if (input.ownerMemberId && input.owner?.status !== 'active') {
    return err('owner_not_active')
  }

  const step = def.initialStep
  const audience = input.audience ?? def.defaultAudience
  const addPeople: readonly CasePerson[] = input.reporterMemberId
    ? [{ memberId: input.reporterMemberId, role: 'reporter' }]
    : []
  const insert: NewCase = {
    id: input.id,
    type: def.key,
    title: input.title,
    stage: stageOf(def, step),
    step,
    severity: input.severity,
    ownerMemberId,
    classCode: input.classCode,
    dueOn: input.dueOn,
    category: input.category,
    audience,
  }
  // The new case as it will be, so each section passes the same checks as a later save.
  const writes: SectionWrite[] = []
  for (const section of input.sections ?? []) {
    if (writes.some((w) => w.key === section.key)) return err('invalid_content')
    const state: CaseState = {
      case: { ...insert, number: 0, closedAt: undefined, version: 0 },
      area: undefined,
      sections: writes.map((w) => ({
        key: w.key,
        content: w.content,
        version: 1,
      })),
      people: addPeople,
    }
    const content = documentContent(state, section.key, section.content, ctx)
    if (!content.ok) return content
    writes.push({
      key: section.key,
      content: content.value,
      expectedVersion: undefined,
    })
  }
  // The due date of a type that derives it comes from the case as created (spec 0021, AC-5).
  const dueOn =
    def.fields.due === 'derived'
      ? derivedDueOf(def, {
          category: input.category,
          sections: contentsOf(writes),
        })
      : input.dueOn
  return ok({
    insert: { ...insert, dueOn },
    addPeople,
    ...(writes.length > 0 ? { sections: writes } : {}),
    events: [
      {
        kind: 'created',
        actor: ctx.actor,
        body: {
          title: input.title,
          step,
          severity: input.severity,
          classCode: input.classCode,
          dueOn,
          category: input.category,
          ownerMemberId,
          audience,
        },
      },
      ...writes.map(
        (w): NewCaseEvent => ({
          kind: 'section_saved',
          actor: ctx.actor,
          sectionKey: w.key,
          body: { content: w.content },
        }),
      ),
    ],
  })
}

// The type's default owner (spec 0003, AC-3; spec 0019, AC-2): the school's active faglig
// leder, else the reporter; or the reporter (the creator) for a type that says so. The create
// check counts this owner as the default (`ownerIsDefault`).
export function defaultOwnerOf(
  def: Pick<CaseTypeDefinition, 'defaultOwner'>,
  input: {
    readonly activeLeaderId?: string
    readonly reporterMemberId?: string
  },
): string | undefined {
  return def.defaultOwner === 'creator'
    ? input.reporterMemberId
    : (input.activeLeaderId ?? input.reporterMemberId)
}

function stageOf(def: CaseTypeDefinition, step: string): CaseStage {
  const found = def.steps[step]
  if (!found) throw new Error(`Unknown step ${step} in ${def.key}`)
  return found.stage
}

export type MoveNeeds = {
  // The first `sectionRequired` section of this move with no saved row yet, a rule without
  // `orReason` before one with it.
  readonly missingSection: string | undefined
  // The missing section's rule says `orReason` (spec 0026, AC-5): a reason may stand in for it.
  readonly reasonForSection: boolean
  // Whether the move is in `reasonRequired`.
  readonly reason: boolean
}

// What a step move needs before it may happen (spec 0018, AC-11), given the keys of the sections
// the case has saved. `changeStep` enforces it; the case page shows it on the move dialog. With
// `savedSinceEntry` (a type with `sectionRequiredSinceEntry`, spec 0021 AC-7), a rule's section
// written at the step being left counts only when saved since the case entered that step.
export function moveNeeds(
  def: CaseTypeDefinition,
  move: { readonly from: string; readonly to: string },
  savedSections: readonly string[],
  savedSinceEntry?: readonly string[],
): MoveNeeds {
  const applies = (rule: { readonly from: string; readonly to: string }) =>
    rule.from === move.from && rule.to === move.to
  const saved = (section: string) =>
    savedSinceEntry !== undefined && sectionOpen(def, section, move.from)
      ? savedSinceEntry.includes(section)
      : savedSections.includes(section)
  const missing = def.sectionRequired.filter(
    (rule) => applies(rule) && !saved(rule.section),
  )
  const rule =
    missing.find((r) => r.orReason !== true) ??
    missing.find((r) => r.orReason === true)
  return {
    missingSection: rule?.section,
    reasonForSection: rule?.orReason === true,
    reason: def.reasonRequired.some(applies),
  }
}

// Whether a move has a `sectionRequired` rule with `orReason` (spec 0026, AC-5), saved or not:
// such a move keeps a reason only while the section is missing.
function movesOrReason(
  def: CaseTypeDefinition,
  move: { readonly from: string; readonly to: string },
): boolean {
  return def.sectionRequired.some(
    (rule) =>
      rule.from === move.from && rule.to === move.to && rule.orReason === true,
  )
}

// `moveNeeds` for a move of this case to `to`, from its saved sections and, on a type with
// `sectionRequiredSinceEntry`, its trail (spec 0021, AC-7).
export function stepMoveNeeds(
  def: CaseTypeDefinition,
  state: CaseState,
  to: string,
): MoveNeeds {
  return moveNeeds(
    def,
    { from: state.case.step, to },
    state.sections.map((s) => s.key),
    def.sectionRequiredSinceEntry
      ? trailOf(def, state).savedSinceEntry
      : undefined,
  )
}

export function changeStep(
  state: CaseState,
  input: {
    readonly to: string
    readonly expectedVersion: number
    readonly reason?: string
    // What the type's `stepCheck` reads, loaded by the edge under the row lock (spec 0020,
    // AC-10); required for a type that declares one.
    readonly facts?: StepFacts
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  const def = typeOf(current.type, ctx)
  if (!def.steps[current.step]?.next.includes(input.to)) {
    return err('invalid_transition')
  }
  const needs = stepMoveNeeds(def, state, input.to)
  if (needs.missingSection && !needs.reasonForSection) {
    return err('section_required')
  }
  if (def.stepCheck) {
    // A move that skipped the facts would pass a check it never ran, so that is a bug.
    if (!input.facts) throw new Error(`${def.key} moves need their facts`)
    const refused = def.stepCheck(state, input.to, {
      ...input.facts,
      now: ctx.now,
    })
    if (refused) return err(refused)
  }
  const given = reasonOf(input.reason)
  // A reason stands in for an `orReason` section only while it is missing (spec 0026, AC-5); once
  // the section is saved, a reason on that move is dropped unless the move needs one anyway.
  const reason =
    needs.missingSection === undefined &&
    !needs.reason &&
    movesOrReason(def, { from: current.step, to: input.to })
      ? undefined
      : given
  if ((needs.reason || needs.missingSection) && !reason) {
    return err('reason_required')
  }

  const stage = stageOf(def, input.to)
  const closing = stage === 'closed'
  const leaving = leavingStep(def, state, ctx)
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: closing
        ? { step: input.to, stage, closedAt: ctx.now }
        : { step: input.to, stage },
    },
    ...leaving.change,
    events: [
      {
        kind: closing ? 'closed' : 'step_changed',
        actor: ctx.actor,
        reason,
        body: { from: current.step, to: input.to },
      },
      ...leaving.events,
    ],
  })
}

// Who leaves with the step (spec 0019, AC-6): the people in a role the type's `stepMovers` names
// for the step the case leaves, so "Send tilbake", closing and cancelling all remove the
// controller, and a later send to control always picks one afresh.
function leavingStep(
  def: CaseTypeDefinition,
  state: CaseState,
  ctx: CaseContext,
): {
  readonly change: Pick<CaseChange, 'removePeople'>
  readonly events: readonly NewCaseEvent[]
} {
  const roles = stepRoles(def, state.case.step)
  const people = state.people
    .filter((p) => roles.includes(p.role))
    .map((p) => ({ memberId: p.memberId, role: p.role }))
  return {
    change: people.length > 0 ? { removePeople: people } : {},
    events: people.map((body) => ({
      kind: 'person_removed',
      actor: ctx.actor,
      body,
    })),
  }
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
  const def = typeOf(current.type, ctx)
  const step = cancelledStep(def)
  const leaving = leavingStep(def, state, ctx)
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: { step, stage: 'cancelled', closedAt: ctx.now },
    },
    ...leaving.change,
    events: [
      {
        kind: 'cancelled',
        actor: ctx.actor,
        reason,
        body: { from: current.step, to: step },
      },
      ...leaving.events,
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
  const step = reopenStepOf(def, state, ctx)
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

// The step reopen lands on: the type's own, or the one its function picks from the case and
// today in Europe/Oslo (spec 0020, AC-7). Never a closed or cancelled step (a bug otherwise).
export function reopenStepOf(
  def: CaseTypeDefinition,
  state: CaseState,
  ctx: Pick<CaseContext, 'now'>,
): string {
  const step =
    typeof def.reopenStep === 'function'
      ? def.reopenStep(state, osloDay(ctx.now))
      : def.reopenStep
  const stage = stageOf(def, step)
  if (stage === 'closed' || stage === 'cancelled') {
    throw new Error(`${def.key} reopens to ${step}, which is ${stage}`)
  }
  return step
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
  readonly category?: string | null
  // Needed when a set due date moves or is cleared.
  readonly reason?: string
  // The role of the owner the case has after this change, read by the edge when the category or
  // the owner changes on a type with `creatorCategories` (spec 0020, AC-2); absent when it found
  // none.
  readonly ownerRole?: MemberRole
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
  // Nobody types a derived title or due date (spec 0021, AC-2, AC-5), not even its own value.
  if (
    (def.fields.title === 'derived' && input.title !== undefined) ||
    (def.fields.due === 'derived' && input.dueOn !== undefined)
  ) {
    return err('field_not_allowed')
  }
  const title = target(input.title, current.title)
  const severity = target(input.severity, current.severity)
  const classCode = target(input.classCode, current.classCode)
  const due = target(input.dueOn, current.dueOn)
  const owner = target(input.ownerMemberId, current.ownerMemberId)
  const category = target(input.category, current.category)

  const problem =
    (severity.changed && fieldProblem(def.fields.severity, severity.to)) ||
    (classCode.changed && fieldProblem(def.fields.class, classCode.to)) ||
    (due.changed && fieldProblem(def.fields.due, due.to)) ||
    (category.changed &&
      (fieldProblem(def.fields.category, category.to) ??
        categoryProblem(def, category.to)))
  if (problem) return err(problem)
  // The type's own rule for the new category (spec 0021, AC-6).
  const refused =
    category.changed &&
    def.categoryCheck?.({
      category: category.to,
      sections: contentsOf(state.sections),
    })
  if (refused) return err(refused)
  // An owner whose role may not create the case's category never holds it (spec 0020, AC-2 and
  // its invariant): an office organiser never owns a pedagogical meeting, so a leader takes it
  // over before changing the kind, and never hands a pedagogical meeting to office.
  const ownerCategories =
    input.ownerRole === undefined
      ? undefined
      : def.creatorCategories?.[input.ownerRole]
  const categoryAfter = category.changed ? category.to : current.category
  if (
    (category.changed || owner.changed) &&
    categoryAfter !== undefined &&
    ownerCategories !== undefined &&
    !ownerCategories.includes(categoryAfter)
  ) {
    return err('owner_category_mismatch')
  }
  // The controller checks the owner's work, so never owns it (spec 0019, AC-6).
  if (
    owner.changed &&
    state.people.some((p) => p.role === 'controller' && p.memberId === owner.to)
  ) {
    return err('controller_is_owner')
  }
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
    ...(category.changed
      ? [
          {
            kind: 'category_changed',
            actor,
            body: { from: category.from, to: category.to },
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

  return ok(
    withDerived(
      def,
      state,
      {
        patch: {
          expectedVersion: input.expectedVersion,
          values: {
            ...(title.changed ? { title: title.to } : {}),
            ...(severity.changed ? { severity: severity.to } : {}),
            ...(category.changed ? { category: category.to } : {}),
            ...(owner.changed ? { ownerMemberId: owner.to } : {}),
            ...(classCode.changed ? { classCode: classCode.to } : {}),
            ...(due.changed ? { dueOn: due.to } : {}),
          },
        },
        events,
      },
      ctx,
    ),
  )
}

export function isEmptyChange(change: CaseChange): boolean {
  return (
    !change.links?.length &&
    !change.insert &&
    !change.patch &&
    !change.sections?.length &&
    !change.addPeople?.length &&
    !change.removePeople?.length &&
    change.events.length === 0
  )
}

// A link from one case to another (spec 0019, AC-9), and `link_added` on both, each naming the
// other case. Never a case to itself. Who may link, and whether both ends are visible, is `can`'s
// and the database's call; a closed or cancelled case may still be linked, since a link adds a
// pointer, not content.
export function linkCases(
  input: {
    readonly fromCaseId: string
    readonly toCaseId: string
    readonly kind: CaseLinkKind
    // The decision of `toCaseId` a follow up is made from (spec 0020, AC-9), on `created_from`
    // only, already normalised to its chain root; both events name it.
    readonly sourceEventId?: string
  },
  ctx: CaseContext,
): Result<CaseLinkChange, 'invalid_link'> {
  const { fromCaseId, toCaseId, kind, sourceEventId } = input
  if (fromCaseId === toCaseId) return err('invalid_link')
  if (sourceEventId !== undefined && kind !== 'created_from') {
    return err('invalid_link')
  }
  const source = sourceEventId === undefined ? {} : { sourceEventId }
  return ok({
    fromCaseId,
    toCaseId,
    kind,
    ...source,
    events: [
      {
        caseId: fromCaseId,
        kind: 'link_added',
        actor: ctx.actor,
        body: { caseId: toCaseId, kind, ...source },
      },
      {
        caseId: toCaseId,
        kind: 'link_added',
        actor: ctx.actor,
        body: { caseId: fromCaseId, kind, ...source },
      },
    ],
  })
}

export function addNote(
  state: CaseState,
  input: { readonly id: string; readonly text: string },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (isFrozen(state.case.stage)) return err('case_frozen')
  const text = noteTextSchema.safeParse(input.text)
  if (!text.success) return err('invalid_content')
  return ok({
    events: [
      {
        id: input.id,
        kind: 'note_added',
        actor: ctx.actor,
        body: { text: text.data },
      },
    ],
  })
}

function sectionOf(
  state: CaseState,
  key: string,
  kind: SectionKind,
  content: unknown,
  ctx: CaseContext,
): Result<Record<string, unknown>, CaseError> {
  const def = typeOf(state.case.type, ctx)
  const sections = def.sections
  const section = Object.hasOwn(sections, key) ? sections[key] : undefined
  // Only a section the type marks `writableWhenFrozen` is written on a closed or cancelled case,
  // and then only at the steps its `sectionSteps` lists (spec 0021, AC-9).
  if (isFrozen(state.case.stage) && !section?.writableWhenFrozen) {
    return err('case_frozen')
  }
  if (!section) return err('unknown_section')
  if (section.kind !== kind) return err('wrong_section_kind')
  // Written only at the steps the type lists for it (spec 0021, AC-4), so the record reads in
  // order.
  if (!sectionOpen(def, key, state.case.step)) return err('section_closed')
  const parsed = section.schema.safeParse(content)
  return parsed.success ? ok(parsed.data) : err('invalid_content')
}

function stepsOfSection(
  def: Pick<CaseTypeDefinition, 'sectionSteps'>,
  key: string,
): readonly string[] | undefined {
  const steps: Readonly<Record<string, readonly string[] | undefined>> =
    def.sectionSteps ?? {}
  return Object.hasOwn(steps, key) ? steps[key] : undefined
}

// Whether a section may be written at a step: always, unless the type's `sectionSteps` lists the
// steps it may be written at (spec 0021, AC-4).
export function sectionOpen(
  def: Pick<CaseTypeDefinition, 'sectionSteps'>,
  key: string,
  step: string,
): boolean {
  const steps = stepsOfSection(def, key)
  return steps === undefined || steps.includes(step)
}

export type SectionPhase = 'open' | 'done' | 'later'

// Where a section stands at a step (spec 0021, AC-4): `open` at a step it may be written at,
// `done` once the case has passed its first such step, `later` before that, in the order the
// type lists its steps. None for a section without `sectionSteps`, which every step shows.
export function sectionPhase(
  def: Pick<CaseTypeDefinition, 'sectionSteps' | 'steps'>,
  key: string,
  step: string,
): SectionPhase | undefined {
  const steps = stepsOfSection(def, key)
  if (steps === undefined) return undefined
  if (steps.includes(step)) return 'open'
  const order = Object.keys(def.steps)
  const first = Math.min(...steps.map((s) => order.indexOf(s)))
  return first < order.indexOf(step) ? 'done' : 'later'
}

// A document section's content as it would be stored: the section's schema, then the type's
// `deriveSection` over it (spec 0021, AC-6), with the case's category and the other sections.
function documentContent(
  state: CaseState,
  key: string,
  content: unknown,
  ctx: CaseContext,
): Result<Record<string, unknown>, CaseError> {
  const parsed = sectionOf(state, key, 'document', content, ctx)
  if (!parsed.ok) return parsed
  const def = typeOf(state.case.type, ctx)
  return ok(
    def.deriveSection
      ? def.deriveSection(key, parsed.value, {
          category: state.case.category,
          sections: contentsOf(state.sections),
        })
      : parsed.value,
  )
}

// A document section: each save raises its version and snapshots the full content. Saving
// content identical to the current version is an empty change for every section of every type
// (spec 0020, AC-4): no event and no new version, so nothing that points at the version (a read
// receipt) is reset, and it is never stale.
export function saveSection(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    // The section version the form loaded; none for a first save.
    readonly expectedVersion?: number
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const content = documentContent(state, input.key, input.content, ctx)
  if (!content.ok) return content
  const current = state.sections.find((s) => s.key === input.key)
  if (
    current &&
    sameContent(current.content, content.value) &&
    !resaveCounts(state, input.key, ctx)
  ) {
    return ok({ events: [] })
  }
  return ok(
    withDerived(
      typeOf(state.case.type, ctx),
      state,
      {
        sections: [
          {
            key: input.key,
            content: content.value,
            expectedVersion: input.expectedVersion,
          },
        ],
        events: [
          {
            kind: 'section_saved',
            actor: ctx.actor,
            sectionKey: input.key,
            body: { content: content.value },
          },
        ],
      },
      ctx,
    ),
  )
}

// Whether saving a section again unchanged still writes (spec 0021, AC-7): on a type with
// `sectionRequiredSinceEntry`, a section a move out of the current step needs, not yet saved since
// the case entered the step, so confirming the same content after a send back or a reopen is a
// save that lets the case move on. Every other unchanged save writes nothing (spec 0020, AC-4).
function resaveCounts(
  state: CaseState,
  key: string,
  ctx: CaseContext,
): boolean {
  const def = typeOf(state.case.type, ctx)
  if (!def.sectionRequiredSinceEntry) return false
  const needed = def.sectionRequired.some(
    (rule) => rule.from === state.case.step && rule.section === key,
  )
  return needed && !trailOf(def, state).savedSinceEntry.includes(key)
}

// Whether two section contents hold the same values, whatever order their keys come in (the
// database's jsonb keeps its own order). A key holding `undefined` counts as absent.
export function sameContent(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b)
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([x], [y]) =>
            x < y ? -1 : x > y ? 1 : 0,
          ),
        )
      : v,
  )
}

// An entries section is never updated: a correction is a new entry pointing back.
export function addEntry(
  state: CaseState,
  input: {
    readonly id: string
    readonly key: string
    readonly content: unknown
    readonly correctsEventId?: string
    // The event `correctsEventId` names, read by the edge; absent when it found none.
    readonly corrected?: Pick<
      CaseEvent,
      'caseId' | 'kind' | 'sectionKey' | 'redaction'
    >
    // Share the new entry with the affected people at once (spec 0004).
    readonly share?: boolean
    // A redacted entry may be corrected too: only a meeting decision, by a leader of it (spec
    // 0020, AC-8; `addMeetingDecision`), so a redacted decision can be settled. Spec 0003 keeps
    // every other correction to an unredacted entry.
    readonly correctsRedacted?: boolean
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const content = sectionOf(state, input.key, 'entries', input.content, ctx)
  if (!content.ok) return content
  if (input.share && !sharesTo(state, input.key, ctx)) {
    return err('not_shareable')
  }
  const corrected = input.corrected
  if (
    input.correctsEventId !== undefined &&
    (!corrected ||
      corrected.caseId !== state.case.id ||
      corrected.kind !== 'entry_added' ||
      corrected.sectionKey !== input.key ||
      (corrected.redaction && !input.correctsRedacted))
  ) {
    return err('invalid_correction')
  }
  return ok({
    events: [
      {
        id: input.id,
        kind: 'entry_added',
        actor: ctx.actor,
        sectionKey: input.key,
        correctsEventId: input.correctsEventId,
        body: { content: content.value },
      },
      ...(input.share
        ? [
            {
              kind: 'entry_shared',
              actor: ctx.actor,
              sectionKey: input.key,
              body: { entryEventId: input.id },
            } as const,
          ]
        : []),
    ],
  })
}

function sharesTo(state: CaseState, key: string, ctx: CaseContext): boolean {
  const sections = typeOf(state.case.type, ctx).sections
  const section = Object.hasOwn(sections, key) ? sections[key] : undefined
  return section?.kind === 'entries' && section.shareTo !== undefined
}

// Who reads a case is not what it says, so this also works on a closed or cancelled case.
export function changeAudience(
  state: CaseState,
  input: { readonly expectedVersion: number; readonly audience: Audience },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const from = state.case.audience
  if (input.audience === from) return ok({ events: [] })
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: { audience: input.audience },
    },
    events: [
      {
        kind: 'audience_changed',
        actor: ctx.actor,
        body: { from, to: input.audience },
      },
    ],
  })
}

// Shares one entry with the section's `shareTo` people, or withdraws it; the latest event
// wins. Also on a closed or cancelled case.
export function shareEntry(
  state: CaseState,
  input: {
    readonly key: string
    // The entry, read by the edge by its id; absent when it found none.
    readonly entry:
      | Pick<CaseEvent, 'id' | 'caseId' | 'kind' | 'sectionKey' | 'redaction'>
      | undefined
    readonly shared: boolean
    // The entry's share state now, folded from the timeline by the edge.
    readonly isShared: boolean
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const sections = typeOf(state.case.type, ctx).sections
  if (!Object.hasOwn(sections, input.key)) return err('unknown_section')
  if (!sharesTo(state, input.key, ctx)) return err('not_shareable')
  const entry = input.entry
  if (
    !entry ||
    entry.caseId !== state.case.id ||
    entry.kind !== 'entry_added' ||
    entry.sectionKey !== input.key ||
    entry.redaction
  ) {
    return err('invalid_share')
  }
  if (input.shared === input.isShared) return ok({ events: [] })
  return ok({
    events: [
      {
        kind: input.shared ? 'entry_shared' : 'entry_unshared',
        actor: ctx.actor,
        sectionKey: input.key,
        body: { entryEventId: entry.id },
      },
    ],
  })
}

function hasPerson(state: CaseState, person: CasePerson): boolean {
  return state.people.some(
    (p) => p.memberId === person.memberId && p.role === person.role,
  )
}

export function addPerson(
  state: CaseState,
  input: CasePerson & {
    // The member's status, read by the edge; absent when it found no such member.
    readonly member?: { readonly status: MemberStatus }
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (isFrozen(state.case.stage)) return err('case_frozen')
  if (!typeOf(state.case.type, ctx).personRoles.includes(input.role)) {
    return err('role_not_allowed')
  }
  const status = input.member?.status
  if (status !== 'active' && status !== 'deactivated')
    return err('member_not_found')
  const person = { memberId: input.memberId, role: input.role }
  if (hasPerson(state, person)) return ok({ events: [] })
  return ok({
    addPeople: [person],
    events: [{ kind: 'person_added', actor: ctx.actor, body: person }],
  })
}

export function removePerson(
  state: CaseState,
  input: CasePerson,
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (isFrozen(state.case.stage)) return err('case_frozen')
  const person = { memberId: input.memberId, role: input.role }
  if (!hasPerson(state, person)) return err('person_not_found')
  if (person.role === 'reporter') return err('reporter_fixed')
  return ok({
    removePeople: [person],
    events: [{ kind: 'person_removed', actor: ctx.actor, body: person }],
  })
}

// The redaction columns for one event. `clearsBody` only for kinds whose body is free text;
// any other kind keeps its body (a step or date change) and loses only its reason.
export type Redaction = {
  readonly at: Date
  readonly byMemberId: string
  readonly reason: string
  readonly clearsBody: boolean
}

export type RedactError =
  | 'actor_required'
  | 'already_redacted'
  | 'not_redactable'
  | 'reason_required'

type RedactTarget = Pick<CaseEvent, 'kind' | 'body' | 'reason' | 'redaction'>

function clearsBodyOf(event: RedactTarget): boolean {
  return (
    (redactableKinds as readonly string[]).includes(event.kind) &&
    event.body !== undefined
  )
}

// Whether the event still holds text a redaction would remove: its free text body or its reason.
// The page offers "Fjern innhold" on exactly these (spec 0024, AC-2).
export function redactable(event: RedactTarget): boolean {
  return !event.redaction && (clearsBodyOf(event) || event.reason !== undefined)
}

export function redact(
  event: RedactTarget,
  input: { readonly reason?: string },
  ctx: CaseContext,
): Result<Redaction, RedactError> {
  if (ctx.actor.kind !== 'member') return err('actor_required')
  if (event.redaction) return err('already_redacted')
  const clearsBody = clearsBodyOf(event)
  if (!clearsBody && event.reason === undefined) return err('not_redactable')
  const reason = reasonOf(input.reason)
  if (!reason) return err('reason_required')
  return ok({ at: ctx.now, byMemberId: ctx.actor.memberId, reason, clearsBody })
}
