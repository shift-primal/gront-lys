import { osloDay } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import {
  type DeputyArea,
  type MemberRole,
  type MemberStatus,
  teachingRoles,
} from '../tenancy/values.ts'
import {
  addEntry,
  addNote,
  addPerson,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseEvent,
  type CasePerson,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  createCase,
  linkCases,
  type NewCaseEvent,
  reopen,
  saveSection,
} from './case.ts'
import type { SectionEntries, StepFacts } from './define.ts'
import { entryChains } from './entries.ts'
import {
  type DecisionState,
  decisionSource,
  meetingDecisionsSection,
  meetingInFuture,
  openDecisions,
} from './meeting.ts'
import { caseTypeOf } from './registry.ts'
import { vehicleCategory } from './types/deviation.ts'
import {
  type FollowUpSubtask,
  followUpControl,
  followUpSubtasksInputSchema,
  followUpSubtasksSchema,
} from './types/follow-up.ts'
import {
  agendaOwnersOnMeeting,
  isPedagogicalMeeting,
  meetingAgendaSchema,
} from './types/meeting.ts'
import { teaCorrection } from './types/tea-deviation.ts'
import { type Audience, isFrozen, type Severity } from './values.ts'

// A member a deviation may concern, as the edge read it: absent when it found no such member.
export type SuggestedMember = {
  readonly status: MemberStatus
  readonly role: MemberRole
}

function isTeachingMember(member: SuggestedMember | undefined): boolean {
  return (
    member?.status === 'active' &&
    (teachingRoles as readonly string[]).includes(member.role)
  )
}

// The deviation's own rules for "Hva det gjelder" (spec 0018, AC-3, AC-4), on content that
// already passed the section schema: no date after today in Europe/Oslo by the server's clock,
// and a newly suggested teacher must be an active teaching member. A suggestion already saved
// stays valid when that member later leaves; only a change is checked.
function descriptionProblem(
  content: Record<string, unknown>,
  input: {
    readonly suggested?: SuggestedMember
    readonly savedSuggestion?: string
  },
  ctx: CaseContext,
): 'date_in_future' | 'member_not_found' | undefined {
  const occurredOn = content.occurredOn
  if (typeof occurredOn === 'string' && occurredOn > osloDay(ctx.now)) {
    return 'date_in_future'
  }
  const suggestion = content.suggestedAffectedMemberId
  if (
    typeof suggestion === 'string' &&
    suggestion !== input.savedSuggestion &&
    !isTeachingMember(input.suggested)
  ) {
    return 'member_not_found'
  }
  return undefined
}

// The writes a deviation report makes (spec 0007, AC-1; spec 0018, AC-3): the case with its
// reporter and category, and what happened as the `description` section, in one change. Every
// check runs here, before any write.
export function deviationReport(
  input: {
    readonly id: string
    readonly title: string
    readonly text: string
    readonly reporterMemberId: string
    readonly activeLeaderId?: string
    readonly severity?: Severity
    readonly classCode?: string
    readonly category?: string
    readonly occurredOn?: string
    readonly foundBy?: string
    // Kept only for a vehicle incident: a vehicle the form hid is dropped (AC-3).
    readonly vehicle?: string
    readonly suggestedAffectedMemberId?: string
    // The suggested member's status and role, read by the edge.
    readonly suggested?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const created = createCase(
    {
      id: input.id,
      type: 'deviation',
      title: input.title,
      reporterMemberId: input.reporterMemberId,
      activeLeaderId: input.activeLeaderId,
      severity: input.severity,
      classCode: input.classCode,
      category: input.category,
    },
    ctx,
  )
  if (!created.ok) return created
  const insert = created.value.insert
  if (!insert) throw new Error('createCase made no case')
  // The new case as it will be, so the section passes the same checks as any later save.
  const state: CaseState = {
    case: { ...insert, number: 0, closedAt: undefined, version: 0 },
    area: undefined,
    sections: [],
    people: created.value.addPeople ?? [],
  }
  const content = {
    text: input.text,
    occurredOn: input.occurredOn,
    foundBy: input.foundBy,
    vehicle: input.category === vehicleCategory ? input.vehicle : undefined,
    suggestedAffectedMemberId: input.suggestedAffectedMemberId,
  }
  const section = saveSection(
    state,
    { key: 'description', content: withoutUndefined(content) },
    ctx,
  )
  if (!section.ok) return section
  const saved = section.value.sections?.[0]
  if (!saved) throw new Error('saveSection made no section')
  const problem = descriptionProblem(saved.content, input, ctx)
  if (problem) return err(problem)
  return ok({
    ...created.value,
    sections: [saved],
    events: [...created.value.events, ...section.value.events],
  })
}

// The writes "Nytt tiltak" makes (spec 0019, AC-2): the follow up with its owner and deadline,
// the creator as its reporter. "Ansvarlig" is always sent; the creator is the default owner, so
// only another owner needs a leader for the class (`can`). The deadline may not be before today
// in Europe/Oslo by the server's clock (`due_in_past`, the type's `refusePastDue` in `createCase`);
// that is checked on create only, a later
// move to a past date with a reason is allowed (spec 0003). "Flere detaljer" adds, in the same
// change: each affected teacher (`person_added`; only an active teaching member, else
// `member_not_found`) and the description (`text`, and `foundOn` not after today:
// `date_in_future`; a found date needs a text, since it is part of the description).
export function followUpCreate(
  input: {
    readonly id: string
    readonly title: string
    readonly reporterMemberId: string
    readonly ownerMemberId: string
    // The owner's status, read by the edge; absent when it found no such member.
    readonly owner?: { readonly status: MemberStatus }
    readonly dueOn?: string
    readonly severity?: Severity
    readonly classCode?: string
    readonly category?: string
    // "Beskrivelse" and "Når ble behovet oppdaget?".
    readonly text?: string
    readonly foundOn?: string
    // "Gjelder lærere", with each member's status and role as the edge read them under the
    // creator's RLS; a missing id is no member.
    readonly affectedMemberIds?: readonly string[]
    readonly affected?: Readonly<Record<string, SuggestedMember>>
    // "Opprett tiltak" (AC-10): the case it is made from. The edge has locked it and run
    // `canSpawn` on its full target before this runs.
    readonly sourceCaseId?: string
    // "Opprett tiltak" on one meeting decision (spec 0020, AC-8, AC-9): the decision's event, and
    // the source's `decisions` entries and linked roots, loaded under the source's lock.
    readonly sourceEventId?: string
    readonly sourceDecisions?: StepFacts
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const created = createCase(
    {
      id: input.id,
      type: 'follow_up',
      title: input.title,
      reporterMemberId: input.reporterMemberId,
      ownerMemberId: input.ownerMemberId,
      owner: input.owner,
      dueOn: input.dueOn,
      severity: input.severity,
      classCode: input.classCode,
      category: input.category,
    },
    ctx,
  )
  if (!created.ok) return created
  const today = osloDay(ctx.now)
  if (input.foundOn !== undefined && input.foundOn > today) {
    return err('date_in_future')
  }
  if (input.foundOn !== undefined && input.text === undefined) {
    return err('invalid_content')
  }
  const insert = created.value.insert
  if (!insert) throw new Error('createCase made no case')
  const state: CaseState = {
    case: { ...insert, number: 0, closedAt: undefined, version: 0 },
    area: undefined,
    sections: [],
    people: created.value.addPeople ?? [],
  }
  const affected = input.affected ?? {}
  const people: CasePerson[] = []
  const events: CaseChange['events'][number][] = []
  for (const memberId of new Set(input.affectedMemberIds ?? [])) {
    const member = Object.hasOwn(affected, memberId)
      ? affected[memberId]
      : undefined
    if (!isTeachingMember(member)) return err('member_not_found')
    const added = addPerson(state, { memberId, role: 'affected', member }, ctx)
    if (!added.ok) return added
    people.push(...(added.value.addPeople ?? []))
    events.push(...added.value.events)
  }
  const section =
    input.text === undefined
      ? undefined
      : saveSection(
          state,
          {
            key: 'description',
            content: withoutUndefined({
              text: input.text,
              foundOn: input.foundOn,
            }),
          },
          ctx,
        )
  if (section && !section.ok) return section
  // A decision names its chain root, and only one with no follow up yet (spec 0020, AC-9).
  let sourceEventId: string | undefined
  if (input.sourceEventId !== undefined) {
    if (input.sourceCaseId === undefined || !input.sourceDecisions) {
      return err('invalid_source')
    }
    const root = decisionSource({
      sourceCaseId: input.sourceCaseId,
      eventId: input.sourceEventId,
      ...input.sourceDecisions,
    })
    if (!root.ok) return root
    sourceEventId = root.value
  }
  // The link points from the follow up to the case it was made from, with `link_added` on both.
  const link =
    input.sourceCaseId === undefined
      ? undefined
      : linkCases(
          {
            fromCaseId: input.id,
            toCaseId: input.sourceCaseId,
            kind: 'created_from',
            sourceEventId,
          },
          ctx,
        )
  if (link && !link.ok) return link
  return ok({
    ...created.value,
    addPeople: [...(created.value.addPeople ?? []), ...people],
    ...(section ? { sections: section.value.sections } : {}),
    ...(link ? { links: [link.value] } : {}),
    events: [
      ...created.value.events,
      ...events,
      ...(section ? section.value.events : []),
    ],
  })
}

// The writes "Nytt møte" makes (spec 0020, AC-3): the meeting with its date, category and class,
// the organiser as its reporter and (the type's `defaultOwner: 'creator'`) its owner, each
// participant as a `participant` person, the time, duration, place and purpose as the `plan`
// section, and the form's agenda as the `agenda` section (`saveMeetingDocument`'s rules), in one
// change. Every participant must be an active member (`member_not_found`); the
// organiser is on the meeting already, so naming them is left out, and at least one other person
// must take part (`participant_required`). A deputy lead organising a pedagogical meeting (any
// category but `all_staff` and `other`) must give a class (`field_required`) in an area they hold
// (`forbidden`), so they lead the meeting they organise (AC-2). The date may be in the past, for
// a meeting recorded after it was held. Made from a deviation ("Ta opp i møte", AC-13), it also
// links the meeting to that deviation (`created_from`, with `link_added` on both), and a meeting
// made from a `restricted` deviation is `restricted` too. Every check runs here, before any write.
export function meetingCreate(
  input: {
    readonly id: string
    readonly title: string
    readonly organiserMemberId: string
    // The organiser's role and the areas they hold, from the edge's actor.
    readonly organiser: {
      readonly role: MemberRole
      readonly deputyAreas: readonly DeputyArea[]
    }
    readonly category: string
    readonly dueOn: string
    readonly classCode?: string
    // The deputy area of `classCode`, read by the edge; none for no class or a class with none.
    readonly classArea?: DeputyArea
    readonly plan: {
      readonly startsAt: string
      readonly durationMinutes: number
      readonly place?: string
      readonly purpose?: string
    }
    // "Deltakere", with each member's status and role as the edge read them under the
    // organiser's RLS; a missing id is no member.
    readonly participantMemberIds: readonly string[]
    readonly participants: Readonly<Record<string, SuggestedMember>>
    // "Dagsorden" as the form holds it, filled in from the kind's template (AC-6). The form
    // makes each item's id, so a replayed create writes the same ones. None or empty saves none.
    readonly agenda?: readonly {
      readonly id: string
      readonly text: string
      readonly ownerMemberId?: string
    }[]
    // The deviation the meeting is made from (AC-13), as the edge loaded it under its lock: its
    // id and its audience, never the browser's word for either.
    readonly source?: { readonly caseId: string; readonly audience: Audience }
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError | 'forbidden'> {
  const created = createCase(
    {
      id: input.id,
      type: 'meeting',
      title: input.title,
      reporterMemberId: input.organiserMemberId,
      dueOn: input.dueOn,
      classCode: input.classCode,
      category: input.category,
      audience:
        input.source?.audience === 'restricted' ? 'restricted' : undefined,
    },
    ctx,
  )
  if (!created.ok) return created
  if (
    input.organiser.role === 'deputy_lead' &&
    isPedagogicalMeeting(input.category)
  ) {
    if (input.classCode === undefined) return err('field_required')
    if (
      input.classArea === undefined ||
      !input.organiser.deputyAreas.includes(input.classArea)
    ) {
      return err('forbidden')
    }
  }
  const others = [...new Set(input.participantMemberIds)].filter(
    (memberId) => memberId !== input.organiserMemberId,
  )
  if (others.length === 0) return err('participant_required')
  const insert = created.value.insert
  if (!insert) throw new Error('createCase made no case')
  const state: CaseState = {
    case: { ...insert, number: 0, closedAt: undefined, version: 0 },
    area: undefined,
    sections: [],
    people: created.value.addPeople ?? [],
  }
  const people: CasePerson[] = []
  const events: NewCaseEvent[] = []
  for (const memberId of others) {
    const member = Object.hasOwn(input.participants, memberId)
      ? input.participants[memberId]
      : undefined
    if (member?.status !== 'active') return err('member_not_found')
    const added = addPerson(
      state,
      { memberId, role: 'participant', member },
      ctx,
    )
    if (!added.ok) return added
    people.push(...(added.value.addPeople ?? []))
    events.push(...added.value.events)
  }
  const plan = saveSection(
    state,
    { key: 'plan', content: withoutUndefined({ ...input.plan }) },
    ctx,
  )
  if (!plan.ok) return plan
  const agendaItems = input.agenda ?? []
  const agenda =
    agendaItems.length > 0
      ? saveMeetingDocument(
          {
            ...state,
            people: [...state.people, ...people],
          },
          {
            key: 'agenda',
            content: {
              items: agendaItems.map((item) => withoutUndefined(item)),
            },
          },
          ctx,
        )
      : undefined
  if (agenda && !agenda.ok) return agenda
  const link =
    input.source === undefined
      ? undefined
      : linkCases(
          {
            fromCaseId: input.id,
            toCaseId: input.source.caseId,
            kind: 'created_from',
          },
          ctx,
        )
  if (link && !link.ok) return link
  return ok({
    ...created.value,
    addPeople: [...(created.value.addPeople ?? []), ...people],
    sections: [
      ...(plan.value.sections ?? []),
      ...(agenda?.value.sections ?? []),
    ],
    ...(link ? { links: [link.value] } : {}),
    events: [
      ...created.value.events,
      ...events,
      ...plan.value.events,
      ...(agenda?.value.events ?? []),
    ],
  })
}

// One save of a meeting's document section (spec 0020, AC-4): the section's schema and writers
// as for any section, plus the agenda's own rule: an item is brought by the meeting's owner or
// one of its people, or someone the saved agenda already names, else `invalid_content`. An
// unchanged save is empty before that rule, as on every type. The plan moves with "Flytt møtet"
// (build task 3).
export function saveMeetingDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    readonly expectedVersion?: number
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const saved = saveSection(state, input, ctx)
  if (!saved.ok || input.key !== 'agenda') return saved
  // Nothing changed, so nothing is written and there is nothing new to check.
  if (!saved.value.sections?.length) return saved
  const agenda = meetingAgendaSchema.safeParse(input.content)
  if (!agenda.success) return err('invalid_content')
  const before = meetingAgendaSchema.safeParse(
    state.sections.find((s) => s.key === 'agenda')?.content,
  )
  return agendaOwnersOnMeeting(agenda.data, {
    ownerMemberId: state.case.ownerMemberId,
    people: state.people,
    savedAgenda: before.success ? before.data : undefined,
  })
    ? saved
    : err('invalid_content')
}

// "Flytt møtet" (spec 0020, AC-7): the date, time and length in one change, the due change
// (`due_changed`, with its reason) and the `plan` save together. Changing only the time, the
// length, the place or the purpose needs no reason and writes the `plan` save alone; changing
// nothing is an empty change. While the meeting is held or closed, a date after today in
// Europe/Oslo is `meeting_in_future`, so a held or closed meeting never has a future date.
export function meetingMove(
  state: CaseState,
  input: {
    readonly expectedVersion: number
    // The `plan` version the form loaded; none when no plan was saved yet.
    readonly expectedPlanVersion?: number
    readonly dueOn: string
    readonly plan: {
      readonly startsAt: string
      readonly durationMinutes: number
      readonly place?: string
      readonly purpose?: string
    }
    readonly reason?: string
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (current.type !== 'meeting') return err('invalid_transition')
  const held = current.stage === 'in_progress' || current.stage === 'closed'
  if (held && meetingInFuture(input, osloDay(ctx.now))) {
    return err('meeting_in_future')
  }
  const due = changeFields(
    state,
    {
      expectedVersion: input.expectedVersion,
      dueOn: input.dueOn,
      reason: input.reason,
    },
    ctx,
  )
  if (!due.ok) return due
  const plan = saveMeetingDocument(
    state,
    {
      key: 'plan',
      content: withoutUndefined({ ...input.plan }),
      expectedVersion: input.expectedPlanVersion,
    },
    ctx,
  )
  if (!plan.ok) return plan
  return ok({
    ...due.value,
    ...(plan.value.sections?.length ? { sections: plan.value.sections } : {}),
    events: [...due.value.events, ...plan.value.events],
  })
}

// What "Lagre referat og lukk" answers besides its change: the decisions that kept the meeting
// open, none when it closed or was not asked to.
export type MinutesSaved = {
  readonly change: CaseChange
  readonly openDecisions: readonly DecisionState[]
}

// "Lagre referat og lukk" (spec 0020, AC-10): the minutes save, and with `close` the close,
// checked against the meeting as it is with the new minutes saved. When nothing blocks it saves
// and closes in one change; when decisions are still open it saves alone and answers those
// decisions as a normal result; any other refusal (`meeting_in_future`) saves nothing.
export function meetingSaveMinutes(
  state: CaseState,
  input: {
    readonly content: unknown
    // The minutes version the form loaded; none for a first save.
    readonly expectedSectionVersion?: number
    readonly expectedVersion: number
    readonly close: boolean
  },
  facts: StepFacts,
  ctx: CaseContext,
): Result<MinutesSaved, CaseError> {
  const saved = saveMeetingDocument(
    state,
    {
      key: 'minutes',
      content: input.content,
      expectedVersion: input.expectedSectionVersion,
    },
    ctx,
  )
  if (!saved.ok) return saved
  if (!input.close) return ok({ change: saved.value, openDecisions: [] })
  const written = saved.value.sections?.[0]
  const before = state.sections.find((x) => x.key === 'minutes')
  // The meeting as it will be once the minutes are saved; unchanged minutes are saved already.
  const withMinutes: CaseState = written
    ? {
        ...state,
        sections: [
          ...state.sections.filter((x) => x.key !== 'minutes'),
          {
            key: 'minutes',
            content: written.content,
            version: (before?.version ?? 0) + 1,
          },
        ],
      }
    : state
  const closed = changeStep(
    withMinutes,
    { to: 'closed', expectedVersion: input.expectedVersion, facts },
    ctx,
  )
  if (!closed.ok) {
    return closed.error === 'decisions_open'
      ? ok({
          change: saved.value,
          openDecisions: openDecisions(facts.entries, facts.links),
        })
      : closed
  }
  return ok({
    change: {
      ...closed.value,
      ...(saved.value.sections?.length
        ? { sections: saved.value.sections }
        : {}),
      events: [...saved.value.events, ...closed.value.events],
    },
    openDecisions: [],
  })
}

// One new decision on a meeting (spec 0020, AC-4, AC-8): an entry like any other, corrected by a
// new entry that keeps or changes `needsFollowUp`. A leader of the meeting may also correct a
// redacted decision, the one way besides a follow up to settle it; anyone else gets
// `invalid_correction` for that, as spec 0003 says for every other section, and also for an
// older entry of a chain whose current entry is redacted, since that correction would become the
// chain's current state and settle it all the same.
export function addMeetingDecision(
  state: CaseState,
  input: {
    readonly id: string
    readonly content: unknown
    readonly correctsEventId?: string
    // The event `correctsEventId` names, read by the edge; absent when it found none.
    readonly corrected?: Pick<
      CaseEvent,
      'caseId' | 'kind' | 'sectionKey' | 'redaction'
    >
    // Whether the writer leads the meeting (`isCaseLeader`), read by the edge.
    readonly byLeader: boolean
    // The meeting's `decisions` entries, read by the edge under the row lock; only a correction
    // reads them, so a new decision may pass none.
    readonly entries: SectionEntries
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (input.correctsEventId !== undefined && !input.byLeader) {
    const corrects = input.correctsEventId
    const chain = entryChains(input.entries, meetingDecisionsSection).find(
      (c) => c.entries.some((e) => e.id === corrects),
    )
    if (chain?.current.redaction) return err('invalid_correction')
  }
  return addEntry(
    state,
    {
      id: input.id,
      key: 'decisions',
      content: input.content,
      correctsEventId: input.correctsEventId,
      corrected: input.corrected,
      correctsRedacted: input.byLeader,
    },
    ctx,
  )
}

// The member ids "Parter" names (spec 0018, AC-8), from content that may not have passed its
// schema yet, so the edge can read their status before core checks it.
export function partyMemberIds(content: unknown): readonly string[] {
  if (typeof content !== 'object' || content === null) return []
  const parties = (content as { parties?: unknown }).parties
  if (!Array.isArray(parties)) return []
  return parties.flatMap((party: unknown) => {
    const id =
      typeof party === 'object' && party !== null
        ? (party as { memberId?: unknown }).memberId
        : undefined
    return typeof id === 'string' ? [id] : []
  })
}

// Every party member must be a member of the school, active or deactivated (an anonymised member
// is deactivated). Another school's member is read as none, so it answers the same.
function partiesProblem(
  content: Record<string, unknown>,
  members: Readonly<Record<string, { readonly status: MemberStatus }>>,
): 'member_not_found' | undefined {
  const known = (id: string) => {
    const status = Object.hasOwn(members, id) ? members[id]?.status : undefined
    return status === 'active' || status === 'deactivated'
  }
  return partyMemberIds(content).every(known) ? undefined : 'member_not_found'
}

// One save of a deviation's document section (spec 0018, AC-4, AC-8): the section's schema and
// writers as for any section, plus the description's and the parties' own rules.
export function saveDeviationDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    readonly expectedVersion?: number
    // The suggested member's status and role, read by the edge.
    readonly suggested?: SuggestedMember
    // The status of each member "Parter" names, read by the edge; a missing id is none.
    readonly partyMembers?: Readonly<
      Record<string, { readonly status: MemberStatus }>
    >
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const saved = saveSection(state, input, ctx)
  if (!saved.ok) return saved
  const section = saved.value.sections?.[0]
  // Nothing changed, so nothing is written and there is nothing new to check.
  if (!section) return saved
  if (input.key === 'parties') {
    const problem = partiesProblem(section.content, input.partyMembers ?? {})
    return problem ? err(problem) : saved
  }
  if (input.key !== 'description') return saved
  const before = state.sections.find((s) => s.key === 'description')?.content
  const savedSuggestion = before?.suggestedAffectedMemberId
  const problem = descriptionProblem(
    section.content,
    {
      suggested: input.suggested,
      savedSuggestion:
        typeof savedSuggestion === 'string' ? savedSuggestion : undefined,
    },
    ctx,
  )
  return problem ? err(problem) : saved
}

// The subtasks as saved, or none; content that no longer parses counts as none.
function savedSubtasks(state: CaseState): readonly FollowUpSubtask[] {
  const saved = state.sections.find((s) => s.key === 'subtasks')?.content
  const parsed = followUpSubtasksSchema.safeParse(saved)
  return parsed.success ? parsed.data.items : []
}

// One stored item with its keys in one order, so two lists compare as text.
function subtaskOf(item: FollowUpSubtask): FollowUpSubtask {
  return {
    id: item.id,
    text: item.text,
    ...(item.dueOn !== undefined ? { dueOn: item.dueOn } : {}),
    ...(item.doneOn !== undefined ? { doneOn: item.doneOn } : {}),
  }
}

// "Deloppgaver" (spec 0019, AC-4): the whole list as the form sends it, each item `done` or not.
// A newly done item takes today in Europe/Oslo from `ctx.now`; one already done keeps its saved
// date; an undone one has none. The list may shrink and be reordered. A save that leaves the list
// as saved (a repeated tick) is an empty change, so it writes nothing and is never stale.
function subtasksChange(
  state: CaseState,
  input: { readonly content: unknown; readonly expectedVersion?: number },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (isFrozen(state.case.stage)) return err('case_frozen')
  const parsed = followUpSubtasksInputSchema.safeParse(input.content)
  if (!parsed.success) return err('invalid_content')
  const before = savedSubtasks(state)
  const doneBefore = new Map(
    before.flatMap((item) =>
      item.doneOn !== undefined ? [[item.id, item.doneOn] as const] : [],
    ),
  )
  const today = osloDay(ctx.now)
  const items = parsed.data.items.map((item) =>
    subtaskOf({
      id: item.id,
      text: item.text,
      dueOn: item.dueOn,
      doneOn: item.done ? (doneBefore.get(item.id) ?? today) : undefined,
    }),
  )
  // A list left as saved (a repeated tick), or an empty first list, writes nothing.
  const unchanged =
    JSON.stringify(items) === JSON.stringify(before.map(subtaskOf))
  if (unchanged) return ok({ events: [] })
  return saveSection(
    state,
    {
      key: 'subtasks',
      content: { items },
      expectedVersion: input.expectedVersion,
    },
    ctx,
  )
}

// One save of a follow up's document section (spec 0019, AC-3, AC-4): the section's schema and
// writers as for any section, plus "Når ble behovet oppdaget?" never after today in Europe/Oslo,
// and the subtasks' own rules (`subtasksChange`).
export function saveFollowUpDocument(
  state: CaseState,
  input: {
    readonly key: string
    readonly content: unknown
    readonly expectedVersion?: number
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (input.key === 'subtasks') return subtasksChange(state, input, ctx)
  const saved = saveSection(state, input, ctx)
  if (!saved.ok || input.key !== 'description') return saved
  const foundOn = saved.value.sections?.[0]?.content.foundOn
  return typeof foundOn === 'string' && foundOn > osloDay(ctx.now)
    ? err('date_in_future')
    : saved
}

// "Send til kontroll" (spec 0019, AC-6): the only way into `for_control`, from `in_progress`, in
// one change: the chosen member as the one `controller` and the step move. The controller must
// be an active member (`member_not_found`) other than the owner (`controller_is_owner`). Any
// other controller on the case leaves; the chosen one already there is kept, so re-picking the
// same member writes no remove and add pair. Who may is `can`'s call on `changeStep` (the owner
// or a leader), and `canChange` checks the controller with the move.
export function sendToControl(
  state: CaseState,
  input: {
    readonly expectedVersion: number
    readonly controllerMemberId: string
    // The member's status, read by the edge; absent when it found no such member.
    readonly controller?: { readonly status: MemberStatus }
    readonly reason?: string
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  const stage = caseTypeOf(current.type, ctx.types).steps[followUpControl.to]
    ?.stage
  if (
    current.type !== 'follow_up' ||
    current.step !== followUpControl.from ||
    !stage
  ) {
    return err('invalid_transition')
  }
  if (input.controllerMemberId === current.ownerMemberId) {
    return err('controller_is_owner')
  }
  if (input.controller?.status !== 'active') return err('member_not_found')
  const role = followUpControl.role
  const others = state.people.filter(
    (p) => p.role === role && p.memberId !== input.controllerMemberId,
  )
  const kept = state.people.some(
    (p) => p.role === role && p.memberId === input.controllerMemberId,
  )
  const chosen: CasePerson = { memberId: input.controllerMemberId, role }
  const removed = others.map((p) => ({ memberId: p.memberId, role }))
  const events: readonly NewCaseEvent[] = [
    ...removed.map(
      (body): NewCaseEvent => ({
        kind: 'person_removed',
        actor: ctx.actor,
        body,
      }),
    ),
    ...(kept
      ? []
      : [
          {
            kind: 'person_added',
            actor: ctx.actor,
            body: chosen,
          } as const,
        ]),
    {
      kind: 'step_changed',
      actor: ctx.actor,
      reason: input.reason?.trim() || undefined,
      body: { from: current.step, to: followUpControl.to },
    },
  ]
  return ok({
    patch: {
      expectedVersion: input.expectedVersion,
      values: { step: followUpControl.to, stage },
    },
    ...(kept ? {} : { addPeople: [chosen] }),
    ...(removed.length > 0 ? { removePeople: removed } : {}),
    events,
  })
}

// The roles that may fix a TEA deviation in TSK (spec 0035, AC-2): every teaching role and the
// office, never a member who is not active.
export const teaCorrectorRoles: readonly MemberRole[] = [
  ...teachingRoles,
  'office',
]

// "Start retting" (spec 0035, AC-2): the one who fixes it in TSK and the move to `correcting` in
// one change; from `verifying` it is "Send tilbake" and needs a reason. The move is `changeStep`'s, with its checks (a triage that found no TEA
// error, `triage_not_tea`); any other corrector is removed, and leaving `correcting` later
// removes the one chosen here (`leavingStep`).
export function startTeaCorrection(
  state: CaseState,
  input: {
    readonly expectedVersion: number
    readonly correctorMemberId: string
    // The member's status and role, read by the edge; absent when it found no such member.
    readonly corrector?: SuggestedMember
    readonly reason?: string
    readonly facts?: StepFacts
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const current = state.case
  if (isFrozen(current.stage)) return err('case_frozen')
  if (
    current.type !== 'tea_deviation' ||
    !(teaCorrection.from as readonly string[]).includes(current.step)
  ) {
    return err('invalid_transition')
  }
  const corrector = input.corrector
  if (
    corrector?.status !== 'active' ||
    !teaCorrectorRoles.includes(corrector.role)
  ) {
    return err('member_not_found')
  }
  const move = changeStep(
    state,
    {
      to: teaCorrection.step,
      expectedVersion: input.expectedVersion,
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.facts ? { facts: input.facts } : {}),
    },
    ctx,
  )
  if (!move.ok) return move
  const role = teaCorrection.role
  const others = state.people.filter(
    (p) => p.role === role && p.memberId !== input.correctorMemberId,
  )
  const kept = state.people.some(
    (p) => p.role === role && p.memberId === input.correctorMemberId,
  )
  const chosen: CasePerson = { memberId: input.correctorMemberId, role }
  const removed = [
    ...(move.value.removePeople ?? []),
    ...others.map((p) => ({ memberId: p.memberId, role })),
  ]
  const events: readonly NewCaseEvent[] = [
    ...others.map(
      (p): NewCaseEvent => ({
        kind: 'person_removed',
        actor: ctx.actor,
        body: { memberId: p.memberId, role },
      }),
    ),
    ...(kept
      ? []
      : [{ kind: 'person_added', actor: ctx.actor, body: chosen } as const]),
    ...move.value.events,
  ]
  return ok({
    ...move.value,
    ...(kept ? {} : { addPeople: [...(move.value.addPeople ?? []), chosen] }),
    ...(removed.length > 0 ? { removePeople: removed } : {}),
    events,
  })
}

// AC-5: the leader or owner adds an active teaching member as `affected` (the role and status
// are checked again at that moment, read by the edge). The reporter may be added too.
export function addAffectedPerson(
  state: CaseState,
  input: {
    readonly memberId: string
    // The member's status and role, read by the edge; absent when it found no such member.
    readonly member?: SuggestedMember
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  if (!isTeachingMember(input.member)) return err('member_not_found')
  return addPerson(
    state,
    { memberId: input.memberId, role: 'affected', member: input.member },
    ctx,
  )
}

// AC-5: whom "Foreslått berørt lærer" offers to add, if anyone: the description's suggestion,
// while that member is still active and not already on the case as `affected`. Whether the
// viewer may read the description and add people is `caseView`'s and `can`'s call.
export function affectedSuggestion(input: {
  readonly description: Record<string, unknown> | undefined
  readonly people: readonly CasePerson[]
  // The suggested member's status, read by the edge.
  readonly suggested?: { readonly status: MemberStatus }
}): string | undefined {
  const id = input.description?.suggestedAffectedMemberId
  if (typeof id !== 'string') return undefined
  if (input.suggested?.status !== 'active') return undefined
  const added = input.people.some(
    (p) => p.memberId === id && p.role === 'affected',
  )
  return added ? undefined : id
}

function withoutUndefined(
  value: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  )
}

// Where "Neste steg" moves a case: one of the type's steps, or cancel or reopen (spec 0007).
export type MoveTarget =
  | { readonly kind: 'step'; readonly to: string }
  | { readonly kind: 'cancel' | 'reopen' }

// A move and its note as one change (spec 0007, AC-10): the step event first, then the note,
// both checked against the case as loaded. A step move to where the case already is changes
// nothing, so a repeated "Lukk saken" answers as done.
export function moveWithNote(
  state: CaseState,
  input: {
    readonly target: MoveTarget
    readonly expectedVersion: number
    readonly reason?: string
    // A blank note is no note; a note needs the id the dialog made.
    readonly note?: { readonly id: string; readonly text: string }
    // What the type's `stepCheck` reads, loaded by the edge under the row lock (spec 0020,
    // AC-10); a step move on a type that declares one needs it.
    readonly facts?: StepFacts
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError> {
  const { target } = input
  if (target.kind === 'step' && state.case.step === target.to) {
    return ok({ events: [] })
  }
  const moved =
    target.kind === 'step'
      ? changeStep(
          state,
          {
            to: target.to,
            expectedVersion: input.expectedVersion,
            reason: input.reason,
            facts: input.facts,
          },
          ctx,
        )
      : (target.kind === 'cancel' ? cancel : reopen)(
          state,
          { expectedVersion: input.expectedVersion, reason: input.reason },
          ctx,
        )
  if (!moved.ok) return moved
  const text = input.note?.text.trim()
  if (!input.note || !text) return moved
  // Cancel and reopen carry their reason instead.
  if (target.kind !== 'step') return err('invalid_content')
  // On the case as loaded, so a note can go with a close.
  const noted = addNote(state, { id: input.note.id, text }, ctx)
  if (!noted.ok) return noted
  return ok({
    ...moved.value,
    events: [...moved.value.events, ...noted.value.events],
  })
}
