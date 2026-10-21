import {
  type Actor,
  type CaseEvent,
  type CasePerson,
  type CaseRow,
  type CaseSection,
  type CaseState,
  sectionOpen,
} from '../cases/case.ts'
import type { CaseTypeDefinition } from '../cases/define.ts'
import { type CaseTypeRegistry, caseTypeOf } from '../cases/registry.ts'
import {
  type Audience,
  caseAudiences,
  isFrozen,
  redactableKinds,
} from '../cases/values.ts'
import type { DeputyArea } from '../tenancy/values.ts'
import type { AccessActor } from './actor.ts'
import {
  type AccessAction,
  type CaseActionKey,
  can,
  caseActionKeys,
  type SectionActionKey,
} from './can.ts'
import { type CaseTarget, caseTarget, inAudience } from './case.ts'

// An actor the reader may not know: someone who has been on the case, shown as "en kollega".
export type ViewActor = Actor | { readonly kind: 'masked' }

export type ViewEvent = Omit<CaseEvent, 'actor'> & {
  readonly actor: ViewActor
  // The event had a reason this viewer may not read (`reasonReaders`, spec 0021 AC-13).
  readonly reasonHidden?: true
}

export type AllowedActions = {
  readonly case: readonly CaseActionKey[]
  readonly sections: Readonly<Record<string, readonly SectionActionKey[]>>
}

export type CaseView = {
  readonly case: CaseRow
  readonly area: DeputyArea | undefined
  readonly sections: readonly CaseSection[]
  // Every section key of the type the actor reads, saved yet or not (spec 0018, AC-15).
  readonly readsSections: readonly string[]
  // The entries sections whose shared entries the actor reads as a `shareTo` person.
  readonly sharedSections: readonly string[]
  readonly people: readonly CasePerson[]
  readonly events: readonly ViewEvent[]
  // What `can` allows right now, so the UI offers exactly what would succeed.
  readonly allowed: AllowedActions
}

export type ShareEvent = {
  readonly kind: 'entry_shared' | 'entry_unshared'
  readonly entryEventId: string
}

export type CaseViewInput = {
  readonly state: CaseState
  // The events to show (a page of the timeline, or the events since a stale form).
  readonly events: readonly CaseEvent[]
  // Every share event of the case in timeline order, whatever page `events` is.
  readonly shareEvents: readonly ShareEvent[]
  // Everyone who has been on the case: current people plus every `person_added`.
  readonly everPersonIds: readonly string[]
  // The other end of every link the actor sees (`listCaseLinks` under RLS, which shows a link
  // only when both cases are visible). A link event naming any other case is dropped (spec 0019,
  // AC-9); none given means none seen.
  readonly linkedCaseIds?: readonly string[]
}

// Whether the actor reads a section of the type in full: the one rule `caseView` filters the
// sections and their events by, and `allowedActions` its section keys (spec 0020, AC-5).
function sectionReader(
  actor: AccessActor,
  target: CaseTarget,
  def: CaseTypeDefinition,
  types?: CaseTypeRegistry,
): (key: string) => boolean {
  return (key) => {
    const section = Object.hasOwn(def.sections, key)
      ? def.sections[key]
      : undefined
    return section ? inAudience(actor, target, section.readers, types) : false
  }
}

// Latest wins, per entry: a Map keeps the last kind given for each key.
export function sharedEntryIds(
  shareEvents: readonly ShareEvent[],
): ReadonlySet<string> {
  const latest = new Map(shareEvents.map((e) => [e.entryEventId, e.kind]))
  return new Set(
    [...latest].filter(([, kind]) => kind === 'entry_shared').map(([id]) => id),
  )
}

// What one actor reads of a case they can see (spec 0004, AC-10 to AC-15). The spine and its
// events are read by everyone who sees the case.
export function caseView(
  actor: AccessActor,
  input: CaseViewInput,
  types?: CaseTypeRegistry,
): CaseView {
  const { state } = input
  const def = caseTypeOf(state.case.type, types)
  const target = caseTarget(state)
  const me = actor.kind === 'member' ? actor.memberId : undefined
  const readsSection = sectionReader(actor, target, def, types)
  const readsPeople = inAudience(actor, target, def.peopleReaders, types)
  const readsNotes = inAudience(actor, target, def.notesReaders, types)
  const shared = sharedEntryIds(input.shareEvents)
  const sharedToMe = (key: string): boolean => {
    const shareTo = def.sections[key]?.shareTo
    return (
      shareTo !== undefined &&
      target.people.some((p) => p.memberId === me && p.role === shareTo)
    )
  }
  const aboutMe = (event: CaseEvent) => event.body?.memberId === me
  const linked = new Set(input.linkedCaseIds ?? [])
  // A type with `reasonReaders: 'notes'` hides the reasons of its moves from anyone who does not
  // read its notes, like a TEA deviation's reporter (spec 0021, AC-13).
  const hidesReasons = def.reasonReaders === 'notes' && !readsNotes
  const withReason = (event: ViewEvent): ViewEvent => {
    if (!hidesReasons) return event
    // A kind with no free text body had only its reason redacted, so why it was removed is
    // hidden from them too (spec 0024, AC-3).
    if (
      event.redaction &&
      !(redactableKinds as readonly string[]).includes(event.kind)
    ) {
      return { ...event, reasonHidden: true }
    }
    if (event.reason === undefined) return event
    return { ...event, reason: undefined, reasonHidden: true }
  }

  const readable = (event: CaseEvent): boolean => {
    switch (event.kind) {
      case 'section_saved':
      case 'entry_shared':
      case 'entry_unshared':
        return event.sectionKey !== undefined && readsSection(event.sectionKey)
      case 'entry_added':
        return (
          event.sectionKey !== undefined &&
          (readsSection(event.sectionKey) ||
            (sharedToMe(event.sectionKey) && shared.has(event.id)))
        )
      // A note is also read by whoever wrote it, for anyone who writes one with a move but reads
      // no other notes: the controller's note on "Godkjenn og lukk" or "Send tilbake" (spec 0019,
      // AC-6), say.
      case 'note_added':
        return (
          readsNotes ||
          (event.actor.kind === 'member' && event.actor.memberId === me)
        )
      case 'person_added':
      case 'person_removed':
        return readsPeople || aboutMe(event)
      // A link tells of another case, so it shows only to who sees that case too: a deviation's
      // reporter never learns of a follow up they cannot see (spec 0019, AC-9).
      case 'link_added':
      case 'link_removed': {
        const other = event.body?.caseId
        return typeof other === 'string' && linked.has(other)
      }
      default:
        return true
    }
  }

  const masked = (who: Actor): ViewActor =>
    !readsPeople &&
    who.kind === 'member' &&
    who.memberId !== me &&
    who.memberId !== state.case.ownerMemberId &&
    input.everPersonIds.includes(who.memberId)
      ? { kind: 'masked' }
      : who

  return {
    case: state.case,
    area: state.area,
    sections: state.sections.filter((s) => readsSection(s.key)),
    readsSections: Object.keys(def.sections).filter(readsSection),
    sharedSections: Object.keys(def.sections).filter(
      (key) => !readsSection(key) && sharedToMe(key),
    ),
    people: readsPeople
      ? state.people
      : state.people.filter((p) => p.memberId === me),
    events: input.events
      .filter(readable)
      .map((e) => withReason({ ...e, actor: masked(e.actor) })),
    allowed: allowedActions(actor, state, types),
  }
}

export type OfferedActions = AllowedActions & {
  // The steps "Neste steg" offers: the type's `next` for the current step, never the cancelled
  // step (cancel is its own action). Empty unless `changeStep` is offered.
  readonly steps: readonly string[]
}

// What a frozen case still offers: reopen, a participant's read receipt (spec 0020, AC-11), and
// redaction (spec 0003, AC-8; spec 0024, AC-4).
const frozenCaseKeys: readonly CaseActionKey[] = [
  'reopen',
  'confirmMinutes',
  'redact',
]

// What a page offers (spec 0007, AC-14): `allowed` narrowed by the stage. An open case never
// offers reopen; a closed or cancelled case offers only reopen, the read receipt and redaction,
// plus a section the type marks `writableWhenFrozen` at a step it is written at (spec 0021, AC-9:
// the final report). A section the type writes only at some steps offers nothing at any other step
// (spec 0021, AC-4).
export function offeredActions(
  view: Pick<CaseView, 'case' | 'allowed'>,
  types?: CaseTypeRegistry,
): OfferedActions {
  const { case: current, allowed } = view
  const def = caseTypeOf(current.type, types)
  if (isFrozen(current.stage)) {
    return {
      case: allowed.case.filter((key) => frozenCaseKeys.includes(key)),
      sections: Object.fromEntries(
        Object.entries(allowed.sections).map(([key, keys]) => [
          key,
          def.sections[key]?.writableWhenFrozen === true &&
          sectionOpen(def, key, current.step)
            ? keys
            : [],
        ]),
      ),
      steps: [],
    }
  }
  const caseKeys = allowed.case.filter((key) => key !== 'reopen')
  const steps = caseKeys.includes('changeStep')
    ? (def.steps[current.step]?.next ?? []).filter(
        (step) => def.steps[step]?.stage !== 'cancelled',
      )
    : []
  const sections = Object.fromEntries(
    Object.entries(allowed.sections).map(([key, keys]) => [
      key,
      sectionOpen(def, key, current.step) ? keys : [],
    ]),
  )
  return { case: caseKeys, sections, steps }
}

// Every action `can` allows now, run through the same function that enforces it, on the sections
// the actor reads.
export function allowedActions(
  actor: AccessActor,
  state: CaseState,
  types?: CaseTypeRegistry,
): AllowedActions {
  const target: CaseTarget = caseTarget(state)
  const passes = (action: AccessAction) => can(actor, action, types).ok
  const caseKeys = caseActionKeys.filter((key) => {
    if (key === 'changeClass') {
      // Offered when some move is allowed: any for the faglig leder, within the area for a deputy.
      return passes({ kind: 'case', target, key, toArea: state.area })
    }
    if (key === 'changeAudience') {
      return caseAudiences.some(
        (to: Audience) =>
          to !== state.case.audience &&
          passes({ kind: 'case', target, key, toAudience: to }),
      )
    }
    return passes({ kind: 'case', target, key })
  })
  const def = caseTypeOf(state.case.type, types)
  // A section the actor cannot read has no key at all, so its existence never shows (spec 0020,
  // AC-5: the leader note).
  const readsSection = sectionReader(actor, target, def, types)
  const sections = Object.fromEntries(
    Object.entries(def.sections)
      .filter(([section]) => readsSection(section))
      .map(([section, s]) => {
        const keys: readonly SectionActionKey[] =
          s.kind === 'document'
            ? ['saveSection']
            : s.shareTo
              ? ['addEntry', 'shareEntry']
              : ['addEntry']
        return [
          section,
          keys.filter((key) => passes({ kind: 'case', target, key, section })),
        ]
      }),
  )
  return { case: caseKeys, sections }
}
