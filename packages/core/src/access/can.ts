import type { CaseChange, NewCaseEvent } from '../cases/case.ts'
import { stepRoles } from '../cases/define.ts'
import {
  type CaseTypeRegistry,
  caseTypeOf,
  caseTypes,
} from '../cases/registry.ts'
import type {
  Audience,
  CaseEventKind,
  CasePersonRole,
} from '../cases/values.ts'
import { err, ok, type Result } from '../result.ts'
import type { DeputyArea } from '../tenancy/values.ts'
import type { AccessActor, MemberActor } from './actor.ts'
import { type CaseTarget, inAudience, isCaseLeader } from './case.ts'
import { type SchoolActionKey, schoolRule } from './school.ts'

export const caseActionKeys = [
  'changeStep',
  'cancel',
  'reopen',
  'changeTitle',
  'changeDue',
  'changeSeverity',
  'changeOwner',
  'changeClass',
  'changeCategory',
  'changeAudience',
  'addNote',
  'addPerson',
  'removePerson',
  'redact',
  // Linking to another case (spec 0019, AC-9): a pointer, not content, so also on a closed case.
  'link',
  // A participant confirms reading the current minutes of a meeting (spec 0020, AC-11): a
  // receipt, not content, so also on a closed case.
  'confirmMinutes',
  // A type's own people flow for its `flowRoles` (spec 0026, AC-4: a hospitering's "Endre
  // deltakere"): leaders and the owner, on a type that has such roles.
  'changeFlowPeople',
] as const
export const sectionActionKeys = [
  'saveSection',
  'addEntry',
  'shareEntry',
] as const

export type CaseActionKey = (typeof caseActionKeys)[number]
export type SectionActionKey = (typeof sectionActionKeys)[number]

// The spine fields `changeFields` may touch, each with the action that guards it.
export const fieldActions = {
  title: 'changeTitle',
  due: 'changeDue',
  severity: 'changeSeverity',
  owner: 'changeOwner',
  class: 'changeClass',
  category: 'changeCategory',
} as const satisfies Record<string, CaseActionKey>

export type ChangeableField = keyof typeof fieldActions

export type CaseAction =
  | {
      readonly key: Exclude<
        CaseActionKey,
        'changeClass' | 'changeAudience' | 'addPerson' | 'removePerson'
      >
    }
  // `role` is the place the person takes or leaves; none when the caller does not say yet.
  | {
      readonly key: 'addPerson' | 'removePerson'
      readonly role?: CasePersonRole
    }
  // `toArea` is the area of the new class; none when it is cleared or has no area.
  | { readonly key: 'changeClass'; readonly toArea?: DeputyArea }
  | { readonly key: 'changeAudience'; readonly toAudience: Audience }
  | {
      readonly key: 'changeFields'
      readonly fields: readonly ChangeableField[]
      readonly toArea?: DeputyArea
    }
  | { readonly key: SectionActionKey; readonly section: string }

export type AccessAction =
  | {
      readonly kind: 'school'
      readonly key: SchoolActionKey
      readonly targetMemberId?: string
    }
  | {
      readonly kind: 'create'
      readonly type: string
      readonly audience: Audience
      // The area of the new case's class, if any.
      readonly area: DeputyArea | undefined
      // False when the input names an owner other than the default (the active faglig leder,
      // else the reporter). Only a leader may, since owner changes are a leader's too.
      readonly ownerIsDefault: boolean
      // The new case's category, checked against the type's `creatorCategories` (spec 0020,
      // AC-2). None asks whether the role may create the type at all.
      readonly category?: string | undefined
    }
  | ({ readonly kind: 'case'; readonly target: CaseTarget } & CaseAction)

export type AccessError = 'forbidden' | 'read_only'

const allowed: Result<void, AccessError> = ok()
const forbidden = err('forbidden')

// The only permission decision (spec 0004). Whether a case is visible at all is the
// database's call (`app_case_visible`); this runs on cases the actor can already see.
export function can(
  actor: AccessActor,
  action: AccessAction,
  types?: CaseTypeRegistry,
): Result<void, AccessError> {
  if (action.kind === 'school') return canSchool(actor, action)
  // Every create and every case action writes.
  if (actor.kind === 'member' && actor.access === 'read_only') {
    return err('read_only')
  }
  if (action.kind === 'create') return canCreate(actor, action, types)
  return canCase(actor, action, types) ? allowed : forbidden
}

function canSchool(
  actor: AccessActor,
  action: Extract<AccessAction, { kind: 'school' }>,
): Result<void, AccessError> {
  // Worker jobs never go through school actions; they call the case helpers directly.
  if (actor.kind !== 'member') return forbidden
  const rule = schoolRule(action.key)
  if (rule.write && actor.access === 'read_only') return err('read_only')
  const self =
    action.targetMemberId === actor.memberId &&
    (rule.self ?? []).includes(actor.role)
  return rule.roles.includes(actor.role) || self ? allowed : forbidden
}

function leadsArea(actor: MemberActor, area: DeputyArea | undefined): boolean {
  return (
    actor.role === 'faglig_leder' ||
    (actor.role === 'deputy_lead' &&
      area !== undefined &&
      actor.deputyAreas.includes(area))
  )
}

// Any creator may narrow to `restricted` or keep the default; widening needs a leader for the
// case's class. A role the type limits to some categories creates only those (spec 0020, AC-2).
function canCreate(
  actor: AccessActor,
  action: Extract<AccessAction, { kind: 'create' }>,
  types: CaseTypeRegistry | undefined,
): Result<void, AccessError> {
  if (actor.kind !== 'member') return allowed
  const def = caseTypeOf(action.type, types)
  if (!def.creators.includes(actor.role)) return forbidden
  // Never an audience the type does not allow (spec 0026, AC-12).
  if (
    def.allowedAudiences !== undefined &&
    !def.allowedAudiences.includes(action.audience)
  ) {
    return forbidden
  }
  const categories = def.creatorCategories?.[actor.role]
  if (
    categories !== undefined &&
    action.category !== undefined &&
    !categories.includes(action.category)
  ) {
    return forbidden
  }
  if (!action.ownerIsDefault && !leadsArea(actor, action.area)) return forbidden
  if (
    action.audience === 'restricted' ||
    action.audience === def.defaultAudience
  )
    return allowed
  return leadsArea(actor, action.area) ? allowed : forbidden
}

function canCase(
  actor: AccessActor,
  action: Extract<AccessAction, { kind: 'case' }>,
  types: CaseTypeRegistry | undefined,
): boolean {
  if (actor.kind !== 'member') return action.key !== 'redact'
  const target = action.target
  const leader = isCaseLeader(actor, target, types)
  const owner = target.ownerMemberId === actor.memberId
  const def = caseTypeOf(target.type, types)
  // Whether the actor is among a step's `stepMovers`, or the step lists none.
  const movesAt = (step: string): boolean => {
    const movers = def.stepMovers?.[step]
    return movers === undefined || inAudience(actor, target, movers, types)
  }

  switch (action.key) {
    // At a step the type lists in `stepMovers`, those audiences replace leader or owner (spec
    // 0019, AC-6): out of control, only the controller or a leader moves a follow up.
    case 'changeStep': {
      const movers = def.stepMovers?.[target.step]
      return movers ? inAudience(actor, target, movers, types) : leader || owner
    }
    // Nobody changes a derived title or due date (spec 0021, AC-2, AC-5, AC-13).
    case 'changeTitle':
      return def.fields.title !== 'derived' && (leader || owner)
    case 'changeDue':
      return def.fields.due !== 'derived' && (leader || owner)
    // No frozen check anywhere for a link: "conclude, close, then create follow ups" (AC-9).
    case 'link':
      return leader || owner
    // A place held only at one step (the controller, spec 0019 AC-6) comes and goes with the
    // step move, and a type's `flowRoles` (a hospitering's observer and observed, spec 0026
    // AC-4) only through its own flows, never through a plain person change.
    case 'addPerson':
    case 'removePerson':
      return (
        (action.role === undefined ||
          (!stepRoles(def).includes(action.role) &&
            !(def.flowRoles ?? []).includes(action.role))) &&
        (leader || owner)
      )
    // Leaders cancel and reopen (spec 0003). At a step the type lists in `stepMovers`, cancelling
    // there and reopening a case closed or cancelled from there also need one of its audiences
    // (spec 0021, AC-7): only the faglig leder cancels or reopens a TEA deviation at `verifying`.
    case 'cancel':
      return leader && movesAt(target.step)
    case 'reopen':
      return (
        leader && (target.leftStep === undefined || movesAt(target.leftStep))
      )
    case 'changeSeverity':
    case 'changeOwner':
    // The type of a deviation is the leader's call, like its severity (spec 0018, AC-1).
    case 'changeCategory':
      return leader
    // A deputy never moves a case out of their own areas, or clears its class.
    case 'changeClass':
      return (
        actor.role === 'faglig_leder' ||
        (leader &&
          action.toArea !== undefined &&
          actor.deputyAreas.includes(action.toArea))
      )
    // A deputy may open their own work up to the team, never hide it from themselves. Never to
    // an audience the type does not allow (spec 0026, AC-10: a hospitering is never `team`).
    case 'changeAudience':
      if (
        def.allowedAudiences !== undefined &&
        !def.allowedAudiences.includes(action.toAudience)
      ) {
        return false
      }
      return (
        actor.role === 'faglig_leder' ||
        (leader &&
          (action.toAudience === target.audience ||
            (target.audience === 'standard' && action.toAudience === 'team')))
      )
    case 'changeFields':
      return (
        (action.fields.length > 0 || leader || owner) &&
        action.fields.every((field) => {
          const key = fieldActions[field]
          return canCase(
            actor,
            key === 'changeClass'
              ? { kind: 'case', target, key, toArea: action.toArea }
              : { kind: 'case', target, key },
            types,
          )
        })
      )
    case 'addNote':
      return inAudience(actor, target, def.notesReaders, types)
    case 'redact':
      return actor.role === 'faglig_leder'
    case 'saveSection':
    case 'addEntry': {
      const sections = def.sections
      // An unknown section is core's `unknown_section`, which reveals nothing.
      if (!Object.hasOwn(sections, action.section)) return true
      const section = sections[action.section]
      return section ? inAudience(actor, target, section.writers, types) : true
    }
    // A leader who may also write the section (spec 0021, AC-9: only the faglig leder shares a
    // TEA deviation's final report).
    case 'shareEntry': {
      const section = Object.hasOwn(def.sections, action.section)
        ? def.sections[action.section]
        : undefined
      return (
        leader &&
        (!section || inAudience(actor, target, section.writers, types))
      )
    }
    // Only a current participant confirms, for their own reading (spec 0020, AC-11, AC-15);
    // nobody confirms for someone else, a leader or the organiser included.
    case 'confirmMinutes':
      return target.people.some(
        (p) => p.memberId === actor.memberId && p.role === 'participant',
      )
    case 'changeFlowPeople':
      return (def.flowRoles ?? []).length > 0 && (leader || owner)
  }
}

export type SpawnError = AccessError | 'cannot_spawn'

// "Opprett tiltak" (spec 0019, AC-10): whether the actor may make a case of `type` from a source
// case they can see, run on the source's full target. They must be a leader of the source (an
// owner who leads nothing is refused), may link it, and may create the type at all; then the
// source's type must list `type` in its `spawns`. `forbidden` comes before `cannot_spawn`. The
// create itself still passes `can`'s create check.
export function canSpawn(
  actor: AccessActor,
  source: CaseTarget,
  type: string,
  types?: CaseTypeRegistry,
): Result<void, SpawnError> {
  if (actor.kind === 'member') {
    if (actor.access === 'read_only') return err('read_only')
    const linked = can(
      actor,
      { kind: 'case', target: source, key: 'link' },
      types,
    )
    if (!linked.ok) return linked
    if (!isCaseLeader(actor, source, types)) return forbidden
    // An unknown type falls through to `cannot_spawn` below, never a throw (issue 161).
    const spawned = (types ?? caseTypes)[type]
    if (spawned && !spawned.creators.includes(actor.role)) return forbidden
  }
  const spawns = caseTypeOf(source.type, types).spawns ?? []
  return spawns.includes(type) ? allowed : err('cannot_spawn')
}

// The action each event of a change stands for. `created` is the create check's.
const eventActions: Partial<
  Record<CaseEventKind, CaseActionKey | SectionActionKey>
> = {
  step_changed: 'changeStep',
  closed: 'changeStep',
  cancelled: 'cancel',
  reopened: 'reopen',
  title_changed: 'changeTitle',
  severity_changed: 'changeSeverity',
  owner_changed: 'changeOwner',
  class_changed: 'changeClass',
  category_changed: 'changeCategory',
  due_set: 'changeDue',
  due_changed: 'changeDue',
  audience_changed: 'changeAudience',
  note_added: 'addNote',
  entry_added: 'addEntry',
  section_saved: 'saveSection',
  entry_shared: 'shareEntry',
  entry_unshared: 'shareEntry',
  person_added: 'addPerson',
  person_removed: 'removePerson',
  link_added: 'link',
  link_removed: 'link',
  minutes_read: 'confirmMinutes',
}

// The action a change's step event stands for, if it moves the case at all.
function stepActionOf(
  events: readonly NewCaseEvent[],
): 'changeStep' | 'cancel' | 'reopen' | undefined {
  for (const event of events) {
    const key = eventActions[event.kind]
    if (key === 'changeStep' || key === 'cancel' || key === 'reopen') return key
  }
  return undefined
}

function roleOf(event: NewCaseEvent): CasePersonRole | undefined {
  return event.kind === 'person_added' || event.kind === 'person_removed'
    ? event.body.role
    : undefined
}

// The action one event of a change is checked as. Two events go with the step move they ride on
// (spec 0019, AC-6): a person in a role held only at a step (the controller added by "Send til
// kontroll", removed by "Send tilbake", closing or cancelling), and a note on a move out of a
// step the type lists in `stepMovers`, so the controller's two moves pass for the controller and
// only for whoever may make that move. Anything else is checked as its own action.
function eventAction(
  event: NewCaseEvent,
  stepAction: ReturnType<typeof stepActionOf>,
  scoped: readonly CasePersonRole[],
  movesOutOfStepMovers: boolean,
  flows: readonly CasePersonRole[],
): CaseAction | undefined {
  const key = eventActions[event.kind]
  if (!key) return undefined
  // A derived due date (spec 0021, AC-5) is core's own, written in the same change as the save
  // or field change it follows from, which is checked as itself.
  if (
    (event.kind === 'due_set' || event.kind === 'due_changed') &&
    event.body.derived === true
  ) {
    return undefined
  }
  const role = roleOf(event)
  if (role !== undefined && scoped.includes(role) && stepAction) {
    return { key: stepAction }
  }
  // A place only the type's own flow sets (spec 0026, AC-4) is checked as that flow.
  if (role !== undefined && flows.includes(role)) {
    return { key: 'changeFlowPeople' }
  }
  if (key === 'addPerson' || key === 'removePerson') return { key, role }
  if (
    key === 'addNote' &&
    stepAction === 'changeStep' &&
    movesOutOfStepMovers
  ) {
    return { key: 'changeStep' }
  }
  if (key === 'saveSection' || key === 'addEntry' || key === 'shareEntry') {
    return { key, section: event.sectionKey ?? '' }
  }
  if (key === 'changeAudience') {
    return { key, toAudience: (event.body as { to: Audience }).to }
  }
  if (key === 'changeClass') return { key }
  return { key }
}

// Checks what a change really does, event by event, so a declared action can never carry
// more than it says (an entry shared at once also needs the share right). `toArea` is the area
// of a new class, read by the edge.
export function canChange(
  actor: AccessActor,
  target: CaseTarget,
  change: CaseChange,
  toArea?: DeputyArea,
  types?: CaseTypeRegistry,
): Result<void, AccessError> {
  const def = caseTypeOf(target.type, types)
  const stepAction = stepActionOf(change.events)
  const scoped = stepRoles(def)
  const movesOutOfStepMovers = def.stepMovers?.[target.step] !== undefined
  for (const event of change.events) {
    const action = eventAction(
      event,
      stepAction,
      scoped,
      movesOutOfStepMovers,
      def.flowRoles ?? [],
    )
    if (!action) continue
    const check = can(
      actor,
      {
        kind: 'case',
        target,
        ...(action.key === 'changeClass'
          ? { key: action.key, toArea }
          : action),
      },
      types,
    )
    if (!check.ok) return check
  }
  return allowed
}
