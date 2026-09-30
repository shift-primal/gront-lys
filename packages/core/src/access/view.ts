import type {
  Actor,
  CaseEvent,
  CasePerson,
  CaseRow,
  CaseSection,
  CaseState,
} from '../cases/case.ts'
import { type CaseTypeRegistry, caseTypeOf } from '../cases/registry.ts'
import { type Audience, caseAudiences } from '../cases/values.ts'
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

export type ViewEvent = Omit<CaseEvent, 'actor'> & { readonly actor: ViewActor }

export type AllowedActions = {
  readonly case: readonly CaseActionKey[]
  readonly sections: Readonly<Record<string, readonly SectionActionKey[]>>
}

export type CaseView = {
  readonly case: CaseRow
  readonly area: DeputyArea | undefined
  readonly sections: readonly CaseSection[]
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
}

// Latest wins, per entry.
export function sharedEntryIds(
  shareEvents: readonly ShareEvent[],
): ReadonlySet<string> {
  return shareEvents.reduce(
    (shared, e) => {
      const next = new Set(shared)
      if (e.kind === 'entry_shared') next.add(e.entryEventId)
      else next.delete(e.entryEventId)
      return next
    },
    new Set<string>() as ReadonlySet<string>,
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
  const readsSection = (key: string): boolean => {
    const section = Object.hasOwn(def.sections, key)
      ? def.sections[key]
      : undefined
    return section ? inAudience(actor, target, section.readers) : false
  }
  const readsPeople = inAudience(actor, target, def.peopleReaders)
  const readsNotes = inAudience(actor, target, def.notesReaders)
  const shared = sharedEntryIds(input.shareEvents)
  const sharedToMe = (key: string): boolean => {
    const shareTo = def.sections[key]?.shareTo
    return (
      shareTo !== undefined &&
      target.people.some((p) => p.memberId === me && p.role === shareTo)
    )
  }
  const aboutMe = (event: CaseEvent) => event.body?.memberId === me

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
      case 'note_added':
        return readsNotes
      case 'person_added':
      case 'person_removed':
        return readsPeople || aboutMe(event)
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
    people: readsPeople
      ? state.people
      : state.people.filter((p) => p.memberId === me),
    events: input.events
      .filter(readable)
      .map((e) => ({ ...e, actor: masked(e.actor) })),
    allowed: allowedActions(actor, state, types),
  }
}

// Every action `can` allows now, run through the same function that enforces it.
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
  const sections = Object.fromEntries(
    Object.entries(def.sections).map(([section, s]) => {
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
