import {
  type CaseTarget,
  type CaseView,
  type ChangeableField,
  can,
  canPrintCase,
  canSpawn,
  isCaseLeader,
  type MemberActor,
  offeredActions,
  type SectionActionKey,
  timelineActor,
  type ViewEvent,
} from '@gront-lys/core/access'
import {
  affectedSuggestion,
  type CaseError,
  type CaseEventKind,
  type CaseFieldsChange,
  type CasePerson,
  type CaseStage,
  type CaseTypeDefinition,
  caseReference,
  caseTypeKeys,
  caseTypeOf,
  changeFields,
  confirmMinutesRead,
  type DecisionState,
  type DeviationAssessment,
  type DeviationConclusion,
  type DeviationFoundBy,
  type DeviationParties,
  type DeviationPartyRole,
  type DueEnd,
  decisionStates,
  deviationAssessmentSchema,
  deviationConclusionSchema,
  deviationFoundBy,
  deviationPartiesSchema,
  deviationPartyRoles,
  deviationReport,
  dueEnds,
  type FollowUpDescription,
  type FollowUpSubtasks,
  followUpControl,
  followUpDescriptionSchema,
  followUpSubtasksSchema,
  type HospiteringJointClosing,
  type HospiteringLeaderComment,
  type HospiteringPlan,
  type HospiteringText,
  hospiteringCollegialObserverRoles,
  hospiteringJointClosingSchema,
  hospiteringLeaderCommentSchema,
  hospiteringObservedRoles,
  hospiteringPlanSchema,
  hospiteringTextSchema,
  type MeetingAgenda,
  type MeetingLeaderNote,
  type MeetingMinutes,
  type MeetingPlan,
  type MinutesReceipt,
  type MoveNeeds,
  type MoveTarget,
  meetingAgendaSchema,
  meetingLeaderNoteSchema,
  meetingMinutesSchema,
  meetingMove,
  meetingPlanSchema,
  meetingSaveMinutes,
  minutesReceipts,
  minutesSection,
  moveNeeds,
  moveWithNote,
  parseReference,
  partyMemberIds,
  redactable,
  type reportDeviationForm,
  type Severity,
  type StepFacts,
  saveDeviationDocument,
  saveFollowUpDocument,
  saveHospiteringDocument,
  saveMeetingDocument,
  saveTeaDocument,
  sectionPhase,
  stepMoveNeeds,
  type TeaCorrection,
  type TeaInvestigation,
  type TeaNotification,
  type TeaReport,
  type TeaTriage,
  type TeaVerification,
  teaCorrection as teaCorrectionPlace,
  teaCorrectionStoredSchema,
  teaCorrectorRoles,
  teaDeadlineView,
  teaInvestigationSchema,
  teaNotificationSchema,
  teaReportStoredSchema,
  teaTriageSchema,
  teaVerificationSchema,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { err } from '@gront-lys/core/result'
import type { MemberRole } from '@gront-lys/core/tenancy'
import {
  activeLeaderId,
  activeMembers,
  activeMembersIn,
  activeTeachingMembers,
  type CaseLinkRow,
  createCaseRecord,
  findCaseByReference,
  hospiteringPlanLines,
  licenceClasses,
  listCaseLinks,
  loadCase,
  loadSectionEntries,
  loadStepFacts,
  type MemberOption,
  memberNames,
  memberStatus,
  memberStatuses,
  queueNewCaseNotice,
  readCase,
  type StaleAnswer,
  type Tx,
  teaTeacherRepeats,
  updateCase,
} from '@gront-lys/db'
import { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { derivedTitle } from '#/features/tea/title'

// The bodies of the case server functions (spec 0007), each run by `schoolHandler` inside the
// school's transaction after the school action's check. Kept apart from `createServerFn` so the
// integration tests drive them through `runSchoolAction`.

type Slug = { readonly slug: string }

export type ReportData = z.output<typeof reportDeviationForm> & Slug

// What a report needs to email the faglig leder (spec 0037, AC-2): whether this deployment sends
// email at all, and a fresh delivery id. The server functions pass the real ones
// (`newCaseNoticeDeps`); left out, nothing is queued.
export type NewCaseNoticeDeps = {
  readonly emailEnabled: boolean
  readonly newDeliveryId: () => string
}

const noNotice: NewCaseNoticeDeps = {
  emailEnabled: false,
  newDeliveryId: () => {
    throw new Error('no email without a delivery id')
  },
}

// After a create, in its transaction (spec 0037, AC-3): the faglig leder's email, when core says
// this report needs one.
export async function queueReportNotice(
  ctx: Pick<SchoolHandlerContext<unknown>, 'tx' | 'actor' | 'scope'>,
  created: { readonly caseId: string; number: number; replayed: boolean },
  type: 'deviation' | 'tea_deviation',
  now: Date,
  deps: NewCaseNoticeDeps = noNotice,
): Promise<void> {
  await queueNewCaseNotice(ctx.tx, {
    schoolId: ctx.scope.schoolId,
    caseId: created.caseId,
    type,
    number: created.number,
    replayed: created.replayed,
    reporter: ctx.actor,
    now,
    deliveryId:
      deps.emailEnabled && !created.replayed ? deps.newDeliveryId() : undefined,
  })
}

// AC-1: a `deviation` case with its reporter and description, written together. The form's id
// makes a repeat land on the first case (AC-2). A class code that is no class comes back as
// `invalid_class` from `createCaseRecord`. Someone else's report emails the faglig leder in the
// same transaction (spec 0037).
export async function reportDeviationAction(
  school: SchoolHandlerContext<ReportData>,
  deps?: NewCaseNoticeDeps,
) {
  const { tx, actor, data } = school
  const leaderId = await activeLeaderId(tx)
  // Every reporter sees the teacher list (spec 0018, AC-6), so reading the suggested member's
  // status and role before the create check tells them nothing new.
  const suggested = data.suggestedAffectedMemberId
    ? await memberStatus(tx, { memberId: data.suggestedAffectedMemberId })
    : undefined
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'deviation',
    actor,
    build: () =>
      deviationReport(
        {
          id: data.id,
          title: data.title,
          text: data.text,
          reporterMemberId: actor.memberId,
          activeLeaderId: leaderId,
          severity: data.severity,
          classCode: data.classCode,
          category: data.category,
          occurredOn: data.occurredOn,
          foundBy: data.foundBy,
          vehicle: data.vehicle,
          suggestedAffectedMemberId: data.suggestedAffectedMemberId,
          suggested,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  await queueReportNotice(school, created.value, 'deviation', ctx.now, deps)
  return {
    ok: true as const,
    value: { reference: caseReference('deviation', created.value.number) },
  }
}

// Who removed an event's text, when and why (spec 0003, AC-8), shown to everyone who reads it.
export type RedactionData = {
  readonly at: Date
  readonly byMemberId: string
  // None for a viewer who may not read the reason that was removed (spec 0021, AC-13).
  readonly reason?: string
}

// One line of "Historikk", with only the plain values its words need.
export type TimelineLine = {
  readonly id: string
  readonly at: Date
  readonly kind: CaseEventKind
  readonly actor:
    | { readonly kind: 'member'; readonly memberId: string }
    | { readonly kind: 'system' | 'masked' }
  readonly redacted: boolean
  readonly redaction?: RedactionData
  // The event still holds text "Fjern innhold" would remove (spec 0024, AC-2).
  readonly redactable?: true
  readonly reason?: string
  // The event had a reason the viewer may not read (spec 0021, AC-13).
  readonly reasonHidden?: boolean
  readonly text?: string
  readonly from?: string
  readonly to?: string
  // The section of a section, entry or share event (spec 0018).
  readonly sectionKey?: string
  // Who a person event names, and as what.
  readonly memberId?: string
  readonly role?: string
  // The other case a link event names, as "Koblede saker" shows it (spec 0019, AC-9); only a
  // case the viewer sees, since `caseView` drops the event otherwise.
  readonly link?: Pick<CaseLinkRow, 'reference' | 'direction' | 'kind' | 'type'>
  // The minutes version a read receipt names (spec 0020, AC-11).
  readonly version?: number
  // A due date core derived, not one a person set (spec 0021, AC-5).
  readonly derived?: boolean
  // Why a derived due date ended (issue 237).
  readonly ended?: DueEnd
}

// One entry of "Fakta" or "Uttalelser" as the viewer may read it (spec 0018, AC-7, AC-15).
export type EntryData = {
  readonly id: string
  readonly at: Date
  readonly actor: TimelineLine['actor']
  readonly redacted: boolean
  readonly redaction?: RedactionData
  readonly redactable?: true
  readonly text?: string
  readonly givenBy?: DeviationPartyRole
  // A meeting decision's "Trenger tiltak" (spec 0020, AC-4).
  readonly needsFollowUp?: boolean
  readonly correctsEventId?: string
  // Only for a viewer offered `shareEntry` on the section.
  readonly shared?: boolean
}

// An entries section the viewer reads in full, or whose shared entries they read as the affected
// teacher (spec 0004, AC-12), with what they may do there.
export type EntriesData = {
  readonly key: string
  readonly entries: readonly EntryData[]
  // False for the affected teacher, who sees only what was shared with them.
  readonly readsAll: boolean
  readonly canAdd: boolean
  readonly canShare: boolean
  // A meeting's "Vedtak" (spec 0020, AC-8): a leader of the meeting may correct a redacted
  // decision with a new entry, which settles it; nobody else, and no other section.
  readonly correctsRedacted: boolean
  // Who a share reaches: the affected teacher, or a TEA deviation's reporter (spec 0021, AC-9).
  readonly shareTo?: 'affected' | 'reporter'
}

// A document section the viewer reads (spec 0018, AC-8 to AC-10): its saved content and version,
// none when nobody has saved it yet.
export type DocumentData<T> = {
  readonly version?: number
  readonly content?: T
  readonly canSave: boolean
}

// "Hva det gjelder" as the viewer may read it (spec 0018, AC-4).
export type DescriptionData = {
  readonly text: string
  readonly version: number
  readonly occurredOn?: string
  readonly foundBy?: DeviationFoundBy
  readonly vehicle?: string
  readonly suggestedAffectedMemberId?: string
}

// One move "Neste steg" offers, with what it needs first (spec 0018, AC-11), so the move dialog
// never reads the registry.
export type CaseMove = {
  readonly to: string
  readonly stage: CaseStage
  // A `sectionRequired` section with nothing saved yet: the dialog points to it instead of moving.
  readonly missingSection?: string
  // The move is in `reasonRequired`, or its missing section may be skipped with a reason, so the
  // dialog asks why.
  readonly needsReason: boolean
  // The missing section's rule says `orReason` (spec 0026, AC-5): the dialog names the section and
  // asks why the case moves without it, instead of refusing.
  readonly reasonForSection?: boolean
  // What the type's `stepCheck` refuses the move for right now (spec 0020, AC-10): the dialog
  // says so in place of the move button.
  readonly blocked?: MoveBlock
}

// The refusals of a type's `stepCheck` the move dialog words (spec 0020, AC-7, AC-10).
export const moveBlocks = [
  'decisions_open',
  'meeting_in_future',
  // A hospitering's (spec 0026, AC-5).
  'hospitering_in_future',
  // A TEA deviation's (spec 0021, AC-7).
  'triage_not_tea',
  'verification_failed',
] as const
export type MoveBlock = (typeof moveBlocks)[number]

// One meeting decision by its chain (spec 0020, AC-8): the chain's current entry, whether it still
// needs its follow up, and that follow up's reference when the viewer can see it.
export type DecisionData = {
  readonly rootId: string
  // The chain's current entry, where "Opprett tiltak" or its follow up shows.
  readonly eventId: string
  readonly open: boolean
  // A follow up is made, whether or not the viewer can see it.
  readonly linked: boolean
  readonly followUpReference?: string
}

// A meeting's read receipts (spec 0020, AC-11), for a reader of "Referat": each current
// participant's state the viewer may see, and whether the viewer may confirm now.
export type ReceiptsData = {
  // The saved minutes version; none while nothing is saved.
  readonly minutesVersion?: number
  readonly participants: readonly MinutesReceipt[]
  // The viewer's own state, when they are a current participant.
  readonly mine?: MinutesReceipt['state']
  // "Jeg har lest referatet": a participant, with minutes saved that they have not confirmed at
  // this version. `confirmMinutes` runs the same checks.
  readonly canConfirm: boolean
}

// A line "Tell for årsplanen" offers (spec 0026, AC-7).
export type HospiteringPlanLine = {
  readonly id: string
  readonly topic: string
  readonly periodStart: string
  readonly periodEnd: string
}

export type CasePageData = {
  readonly reference: string
  readonly caseId: string
  readonly version: number
  readonly type: string
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  readonly severity?: Severity
  readonly classLabel?: string
  readonly dueOn?: string
  // None on a case from before spec 0018 ("Ikke satt").
  readonly category?: string
  readonly ownerMemberId: string
  // Absent when the viewer may not read it.
  // A deviation's "Hva det gjelder"; a follow up's description is `followUpDescription`.
  readonly description?: DescriptionData
  // The entries sections the viewer sees, in the type's order (spec 0018, AC-7).
  readonly entrySections: readonly EntriesData[]
  // The other document sections, each only when the viewer reads it (spec 0018, AC-8 to AC-10).
  readonly parties?: DocumentData<DeviationParties>
  readonly assessment?: DocumentData<DeviationAssessment>
  readonly conclusion?: DocumentData<DeviationConclusion>
  // A follow up's "Beskrivelse" and "Deloppgaver" (spec 0019, AC-3, AC-4), each only when the
  // viewer reads it; its "Fremdrift" is one of `entrySections`.
  readonly followUpDescription?: DocumentData<FollowUpDescription>
  readonly subtasks?: DocumentData<FollowUpSubtasks>
  // A meeting's "Tid og sted", "Dagsorden" and "Referat" (spec 0020, AC-4), which everyone who
  // sees the meeting reads, and "Leders notat" (AC-5), only for a leader of it: for anyone else
  // the key is absent, as it is from `offered`. Its "Vedtak" is one of `entrySections`.
  readonly meetingPlan?: DocumentData<MeetingPlan>
  readonly agenda?: DocumentData<MeetingAgenda>
  readonly minutes?: DocumentData<MeetingMinutes>
  readonly leaderNote?: DocumentData<MeetingLeaderNote>
  // A TEA deviation's "Meldingen" and "Vurdering av meldingen" (spec 0021, AC-3, AC-4), each only
  // when the viewer reads it and narrowed by `sectionSteps`: the current step's section as a form
  // (`canSave`), an earlier one read only and only when saved, a later one never sent. The
  // elevnummer is only ever in `teaReport`.
  readonly teaReport?: DocumentData<TeaReport>
  readonly teaTriage?: DocumentData<TeaTriage>
  // Its "Undersøkelse", "Retting i TSK", "Varsling" and "Kontroll i TEA" (AC-4), narrowed the same
  // way; "Sluttrapport" (AC-9) is one of `entrySections`.
  readonly teaInvestigation?: DocumentData<TeaInvestigation>
  readonly teaCorrection?: DocumentData<TeaCorrection>
  readonly teaNotification?: DocumentData<TeaNotification>
  readonly teaVerification?: DocumentData<TeaVerification>
  // "Etterregistrering" in place of the red chip (AC-5), only for a reader of the report.
  readonly teaBackfill?: boolean
  // Who may fix it in TSK (spec 0035, AC-2, AC-3): the active members in `teaCorrectorRoles`, only
  // while the viewer may start the correction or save the fix. `startWith` fills "Hvem retter i
  // TSK?": the report's teacher when on the list, else the viewer when on it; `viewer` fills "Hvem
  // registrerte det?".
  readonly teaCorrectors?: {
    readonly options: readonly MemberOption[]
    readonly startWith?: string
    readonly viewer?: string
  }
  // The suggestions above "Lukk" (AC-6), for whoever may close, while the part is not saved.
  readonly teaSuggestions?: {
    readonly cause?: 'late' | 'svv_notice' | 'repeat'
    readonly check?: 'wrong_student' | 'svv_notice'
  }
  // A hospitering's "Planlegging", "Observasjon", "Refleksjon", "Felles avslutning" and "Leders
  // kommentar" (spec 0026, AC-3), narrowed by `sectionSteps` as a TEA deviation's are: a section
  // is sent as a form to its writers at its step, read only once its step is done and only when
  // saved, and never before its step. "Faktiske rettelser" is one of `entrySections`.
  readonly hospiteringPlan?: DocumentData<HospiteringPlan>
  readonly observation?: DocumentData<HospiteringText>
  readonly reflection?: DocumentData<HospiteringText>
  readonly jointClosing?: DocumentData<HospiteringJointClosing>
  readonly leaderComment?: DocumentData<HospiteringLeaderComment>
  // A joint closing saved before the case last entered `observed`, which a close no longer counts
  // (AC-3): the section says to save it again.
  readonly jointClosingResave?: boolean
  // A collegial hospitering's note that it never counts for the leader's duty (AC-7).
  readonly hospiteringCollegial?: boolean
  // Who an agenda item may name as bringing it: the meeting's owner and people; only when the
  // viewer may save the agenda.
  readonly agendaOwnerOptions?: readonly MemberOption[]
  // A meeting's decisions by chain (spec 0020, AC-8), for a reader of "Vedtak".
  readonly decisions?: readonly DecisionData[]
  // Its read receipts (AC-11), for a reader of "Referat".
  readonly receipts?: ReceiptsData
  // "Flytt møtet" (AC-7): for a leader or the owner of an open meeting.
  readonly canMoveMeeting?: boolean
  // "Flytt hospiteringen" (spec 0026, AC-5): for a leader or the owner of an open hospitering.
  readonly canMoveHospitering?: boolean
  // "Tell for årsplanen" (spec 0026, AC-7), only on a closed `leader` hospitering: the line it is
  // counted on, for that line's readers (the faglig leder, the observed teacher); else, for the
  // active faglig leder observing it, the offer: the plan for the year of its date, whether that
  // plan is closed, the observed teacher's lines that may take it, and "Hva ble gjort" prefilled.
  readonly planCount?:
    | { readonly kind: 'counted'; readonly topic: string }
    | {
        readonly kind: 'offer'
        readonly year: number
        readonly hasPlan: boolean
        readonly closed: boolean
        readonly teacherId: string
        readonly lines: readonly HospiteringPlanLine[]
        readonly note: string
      }
  // "Endre deltakere" (AC-4): who it may name, only for a leader or the owner while planned. On
  // the faglig leder's own, `leader` is the active faglig leder, always an observer, and
  // `observers` the deputy leads who may join them; on a collegial one, everyone who may observe.
  readonly hospiteringPeopleOptions?: {
    readonly leader?: MemberOption
    readonly observable: readonly MemberOption[]
    readonly observers: readonly MemberOption[]
  }
  // The people on the case the viewer may see: everyone for leaders and the owner, else only
  // their own place (spec 0004).
  readonly people: readonly CasePerson[]
  // "Foreslått berørt lærer" (spec 0018, AC-5): only for a reader of the description who may add
  // people, while the member is active and not yet affected.
  readonly suggestedAffected?: string
  // Who "Parter" may name; only when the viewer may save it.
  readonly memberOptions?: readonly MemberOption[]
  readonly events: readonly TimelineLine[]
  // The newest event this page loaded, for a write's stale answer (AC-13).
  readonly seenEventId: string | undefined
  readonly olderBeforeEventId: string | undefined
  readonly created?: Pick<TimelineLine, 'at' | 'actor'>
  readonly offered: {
    readonly case: readonly string[]
    readonly moves: readonly CaseMove[]
    readonly description: boolean
    // "Send til kontroll" (spec 0019, AC-6): a follow up in progress, for its owner or a leader.
    readonly sendToControl: boolean
  }
  // Who may control it: every active member but the owner; only when `sendToControl` is offered.
  readonly controllerOptions?: readonly MemberOption[]
  // Who the case may be given to; only when `changeOwner` is offered.
  readonly ownerOptions?: readonly MemberOption[]
  // Who the description may suggest and "Personer" may add (spec 0018, AC-6); only when the
  // viewer may edit the description or add people.
  readonly teacherOptions?: readonly MemberOption[]
  // "Koblede saker" (spec 0019, AC-11): the linked cases the viewer can see, never a count.
  readonly links: readonly CaseLinkRow[]
  // "Opprett tiltak" (spec 0019, AC-10): from `canSpawn` on the case's full target, so only a
  // leader of a deviation who may create follow ups sees it. The page never reads the registry.
  readonly canSpawn: boolean
  // "Fjern innhold" on a line or entry (spec 0024, AC-2): the faglig leder only, open or closed.
  readonly canRedact: boolean
  // "Last ned PDF" (spec 0036, AC-11): a leader of an avvik or a TEA avvik, from `canPrintCase` on
  // the case's full target, the same check the printout runs.
  readonly canPrint: boolean
  // "Ta opp i møte" (spec 0020, AC-13): from `canSpawn` for a meeting, so only a leader of a
  // deviation who may create meetings sees it.
  readonly canEscalate: boolean
  // Europe/Oslo, by the server's clock: the latest "Når skjedde det?" may be.
  readonly today: string
  // Names only for the members this page shows; a missing id is a former member.
  readonly names: Readonly<Record<string, string>>
  readonly viewerIsReporter: boolean
  readonly now: Date
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function descriptionOf(section: {
  readonly content: Record<string, unknown>
  readonly version: number
}): DescriptionData {
  const { content } = section
  const foundBy = deviationFoundBy.find((key) => key === content.foundBy)
  return {
    text: text(content.text) ?? '',
    version: section.version,
    occurredOn: text(content.occurredOn),
    foundBy,
    vehicle: text(content.vehicle),
    suggestedAffectedMemberId: text(content.suggestedAffectedMemberId),
  }
}

// What a link event shows of its other case, from the links the viewer sees.
type LinkedCases = ReadonlyMap<string, CaseLinkRow>

function linkedCases(links: readonly CaseLinkRow[]): LinkedCases {
  return new Map(links.map((link) => [link.caseId, link]))
}

function redactionOf(
  event: ViewEvent,
): Pick<TimelineLine, 'redacted' | 'redaction' | 'redactable'> {
  return {
    redacted: event.redaction !== undefined,
    ...(event.redaction
      ? {
          redaction: event.reasonHidden
            ? { at: event.redaction.at, byMemberId: event.redaction.byMemberId }
            : event.redaction,
        }
      : {}),
    ...(redactable(event) ? { redactable: true } : {}),
  }
}

function isDueEnd(value: unknown): value is DueEnd {
  return (dueEnds as readonly unknown[]).includes(value)
}

function lineOf(event: ViewEvent, linked?: LinkedCases): TimelineLine {
  const body = event.body ?? {}
  const other =
    event.kind === 'link_added' || event.kind === 'link_removed'
      ? linked?.get(text(body.caseId) ?? '')
      : undefined
  return {
    id: event.id,
    at: event.createdAt,
    kind: event.kind,
    actor: event.actor,
    ...redactionOf(event),
    reason: event.reason,
    ...(event.reasonHidden ? { reasonHidden: true } : {}),
    ...(body.derived === true ? { derived: true } : {}),
    ...(isDueEnd(body.ended) ? { ended: body.ended } : {}),
    text: text(body.text),
    from: text(body.from),
    to: text(body.to),
    sectionKey: event.sectionKey,
    memberId: text(body.memberId),
    role: text(body.role),
    ...(event.kind === 'minutes_read' && typeof body.sectionVersion === 'number'
      ? { version: body.sectionVersion }
      : {}),
    ...(other
      ? {
          link: {
            reference: other.reference,
            direction: other.direction,
            kind: other.kind,
            type: other.type,
          },
        }
      : {}),
  }
}

// The member ids a set of lines shows: who did it, who an owner change named, who a person
// event added or removed, and who removed its text.
function memberIdsOf(lines: readonly TimelineLine[]): string[] {
  return lines.flatMap((line) => [
    ...(line.actor.kind === 'member' ? [line.actor.memberId] : []),
    ...(line.redaction ? [line.redaction.byMemberId] : []),
    ...(line.kind === 'owner_changed'
      ? [line.from, line.to].filter((id) => id !== undefined)
      : []),
    ...(line.memberId ? [line.memberId] : []),
  ])
}

function entryOf(event: ViewEvent, shared: boolean | undefined): EntryData {
  const content = event.body?.content
  const values =
    typeof content === 'object' && content !== null
      ? (content as Record<string, unknown>)
      : {}
  return {
    id: event.id,
    at: event.createdAt,
    actor: event.actor,
    ...redactionOf(event),
    text: text(values.text),
    givenBy: deviationPartyRoles.find((key) => key === values.givenBy),
    needsFollowUp:
      typeof values.needsFollowUp === 'boolean'
        ? values.needsFollowUp
        : undefined,
    correctsEventId: event.correctsEventId,
    shared,
  }
}

const uuid = z.uuid()

// Only a leader or the owner moves a case, and they read every section a deviation requires, so
// the sections they read are the sections saved; a type whose moves read more (a TEA deviation's
// saves since the step was entered, spec 0021 AC-7) passes `needsOf` from the full state. A type
// with a `stepCheck` (a meeting) also says what that check refuses now, from the facts the page
// loaded.
function movesOf(
  def: CaseTypeDefinition,
  from: string,
  to: string,
  view: { readonly sections: readonly { readonly key: string }[] },
  check?: (to: string) => CaseError | undefined,
  needsOf?: (to: string) => MoveNeeds,
): CaseMove {
  const needs =
    needsOf?.(to) ??
    moveNeeds(
      def,
      { from, to },
      view.sections.map((s) => s.key),
    )
  const stage = def.steps[to]?.stage
  // `offeredActions` only offers steps of the type.
  if (!stage) throw new Error(`Unknown step ${to} in ${def.key}`)
  const refused = check?.(to)
  const blocked = moveBlocks.find((block) => block === refused)
  const orReason = needs.missingSection !== undefined && needs.reasonForSection
  return {
    to,
    stage,
    missingSection: needs.missingSection,
    needsReason: needs.reason || orReason,
    ...(orReason ? { reasonForSection: true } : {}),
    ...(blocked ? { blocked } : {}),
  }
}

// Each decision chain as the page shows it (spec 0020, AC-8): open or settled, and the follow up
// made from it when the viewer sees that follow up (`links` lists only visible ones).
function decisionsOf(
  states: readonly DecisionState[],
  links: readonly CaseLinkRow[],
): DecisionData[] {
  return states.map((d) => {
    const followUp = links.find(
      (link) =>
        link.kind === 'created_from' &&
        link.direction === 'incoming' &&
        link.sourceEventId === d.rootId,
    )
    return {
      rootId: d.rootId,
      eventId: d.current.id,
      open: d.open,
      linked: d.linked,
      ...(followUp ? { followUpReference: followUp.reference } : {}),
    }
  })
}

// The receipts as the page shows them (AC-11), and whether the viewer's own confirm would pass:
// offered `confirmMinutes`, minutes saved, and not already confirmed at this version.
function receiptsOf(input: {
  readonly minutesVersion: number | undefined
  readonly people: readonly CasePerson[]
  readonly receipts: Parameters<typeof minutesReceipts>[0]['receipts']
  readonly confirms: boolean
  readonly memberId: string
}): ReceiptsData {
  const participants = minutesReceipts(input)
  const mine = participants.find((p) => p.memberId === input.memberId)
  return {
    minutesVersion: input.minutesVersion,
    participants,
    ...(mine ? { mine: mine.state } : {}),
    canConfirm:
      input.confirms &&
      input.minutesVersion !== undefined &&
      mine !== undefined &&
      mine.state !== 'read',
  }
}

async function namesOf(
  tx: Tx,
  ids: readonly string[],
): Promise<Readonly<Record<string, string>>> {
  const names = await memberNames(tx, ids)
  return Object.fromEntries(
    [...names].flatMap(([id, name]) => (name ? [[id, name]] : [])),
  )
}

const notFound = { ok: false as const, error: 'not_found' as const }

// Lines per page of "Historikk".
const historyPage = 50
// Lines per read of the case printout (spec 0036, AC-13).
const printPage = 200

// "Hvem retter i TSK?" and "Hvem registrerte det?" (spec 0035, AC-2, AC-3). Every member reads who
// is active, so the list tells nobody anything new.
async function teaCorrectorsOf(
  tx: Tx,
  viewerId: string,
  teacherId: string | undefined,
): Promise<NonNullable<CasePageData['teaCorrectors']>> {
  const options = await activeMembersIn(tx, teaCorrectorRoles)
  const listed = (id: string | undefined) =>
    id !== undefined && options.some((o) => o.id === id) ? id : undefined
  const viewer = listed(viewerId)
  const startWith = listed(teacherId) ?? viewer
  return {
    options,
    ...(startWith ? { startWith } : {}),
    ...(viewer ? { viewer } : {}),
  }
}

// "Vurder å legge til årsak" and "Vurder kontroll i TEA" (spec 0035, AC-6): from the fix missing
// the four day deadline (never a fix of content, which has none, issue 237), where the error was
// found, the error type, and whether the same teacher had another TEA deviation in the year before
// this one. Each only while its part is not saved.
async function teaSuggestionsOf(
  tx: Tx,
  input: {
    readonly caseId: string
    readonly category: string | undefined
    readonly reportedAt: Date | undefined
    readonly report: TeaReport | undefined
    readonly correction: TeaCorrection | undefined
    readonly causeSaved: boolean
    readonly checkSaved: boolean
  },
): Promise<NonNullable<CasePageData['teaSuggestions']>> {
  const svv = input.report?.foundWhere === 'svv_notice'
  const teacherMemberId = input.report?.teacherMemberId
  const repeats = async () =>
    teacherMemberId !== undefined && input.reportedAt !== undefined
      ? teaTeacherRepeats(tx, {
          caseId: input.caseId,
          reportedAt: input.reportedAt,
          teacherMemberId,
        })
      : false
  const cause = input.causeSaved
    ? undefined
    : teaDeadlineView({
          category: input.category,
          sections: { report: input.report, correction: input.correction },
        })?.kind === 'missed'
      ? ('late' as const)
      : svv
        ? ('svv_notice' as const)
        : (await repeats())
          ? ('repeat' as const)
          : undefined
  const check = input.checkSaved
    ? undefined
    : input.category === 'wrong_student'
      ? ('wrong_student' as const)
      : svv
        ? ('svv_notice' as const)
        : undefined
  return { ...(cause ? { cause } : {}), ...(check ? { check } : {}) }
}

// AC-9: the case behind `AVV-<n>`, through `readCase`, newest lines first. A malformed, unknown,
// too large or hidden reference all answer the same `not_found`.
export async function caseByReferenceAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly reference: string
}>) {
  const ref = parseReference(data.reference)
  const type = caseTypeKeys.find((key) => key === ref?.type)
  if (!ref || !type) return notFound
  const caseId = await findCaseByReference(tx, { type, number: ref.number })
  if (!caseId) return notFound
  const read = await readCase(tx, {
    caseId,
    actor,
    newestFirst: true,
    limit: historyPage,
    withEntries: true,
  })
  if (!read.ok) return notFound
  const view = read.value
  const current = view.case
  const def = caseTypeOf(current.type)
  const links = await listCaseLinks(tx, { caseId })
  const linked = linkedCases(links)
  const events = view.events.map((e) => lineOf(e, linked))
  const created = view.created ? lineOf(view.created) : undefined
  const isDeviation = current.type === 'deviation'
  const section = isDeviation
    ? view.sections.find((s) => s.key === 'description')
    : undefined
  const description = section ? descriptionOf(section) : undefined
  const offered = offeredActions(view)
  const offers = (key: string, action: SectionActionKey) =>
    (offered.sections[key] ?? []).includes(action)
  // "Hva det gjelder" on a deviation; a follow up's description has its own `canSave`.
  const editsDescription =
    current.type === 'deviation' && offers('description', 'saveSection')
  // "Personer" adds the affected teacher, on a type that has one (not a meeting, spec 0020).
  const addsPeople =
    offered.case.includes('addPerson') && def.personRoles.includes('affected')
  // The same check `sendFollowUpToControl` runs: `changeStep` from the step control starts at.
  const sendsToControl =
    current.type === 'follow_up' &&
    current.step === followUpControl.from &&
    offered.case.includes('changeStep')

  const entrySections: EntriesData[] = Object.entries(def.sections).flatMap(
    ([key, s]) => {
      if (s.kind !== 'entries') return []
      const readsAll = view.readsSections.includes(key)
      if (!readsAll && !view.sharedSections.includes(key)) return []
      const canShare = offers(key, 'shareEntry')
      const entries = view.entries.filter((e) => e.sectionKey === key)
      // A section written only from a later step (a TEA deviation's final report, spec 0021 AC-4)
      // is not sent before it, unless a reopen left entries in it, which stay readable.
      if (
        sectionPhase(def, key, current.step) === 'later' &&
        entries.length === 0
      ) {
        return []
      }
      return [
        {
          key,
          readsAll,
          ...(s.shareTo ? { shareTo: s.shareTo } : {}),
          canAdd: offers(key, 'addEntry'),
          canShare,
          correctsRedacted:
            current.type === 'meeting' &&
            key === 'decisions' &&
            offers(key, 'addEntry') &&
            isCaseLeader(actor, view.target),
          entries: entries.map((e) =>
            entryOf(e, canShare ? view.sharedEntryIds.has(e.id) : undefined),
          ),
        },
      ]
    },
  )
  // A section the viewer reads, parsed with its own schema; none when they may not read it.
  function documentOf<T>(
    key: string,
    schema: z.ZodType<T>,
  ): DocumentData<T> | undefined {
    if (!view.readsSections.includes(key)) return undefined
    const saved = view.sections.find((x) => x.key === key)
    const parsed = saved ? schema.safeParse(saved.content) : undefined
    return {
      version: saved?.version,
      content: parsed?.success ? parsed.data : undefined,
      canSave: offers(key, 'saveSection'),
    }
  }
  const parties = isDeviation
    ? documentOf('parties', deviationPartiesSchema)
    : undefined
  const assessment = isDeviation
    ? documentOf('assessment', deviationAssessmentSchema)
    : undefined
  const conclusion = isDeviation
    ? documentOf('conclusion', deviationConclusionSchema)
    : undefined
  const isFollowUp = current.type === 'follow_up'
  const followUpDescription = isFollowUp
    ? documentOf('description', followUpDescriptionSchema)
    : undefined
  const subtasks = isFollowUp
    ? documentOf('subtasks', followUpSubtasksSchema)
    : undefined
  const isMeeting = current.type === 'meeting'
  const meetingPlan = isMeeting
    ? documentOf('plan', meetingPlanSchema)
    : undefined
  const agenda = isMeeting
    ? documentOf('agenda', meetingAgendaSchema)
    : undefined
  const minutes = isMeeting
    ? documentOf('minutes', meetingMinutesSchema)
    : undefined
  const leaderNote = isMeeting
    ? documentOf('leader_note', meetingLeaderNoteSchema)
    : undefined
  // A section written only at some steps (spec 0021, AC-4): sent as a form at its step, read only
  // once it is done and was saved, and never before its step.
  function stepDocumentOf<T>(
    key: string,
    schema: z.ZodType<T>,
  ): DocumentData<T> | undefined {
    const phase = sectionPhase(def, key, current.step)
    if (phase === 'later') return undefined
    const doc = documentOf(key, schema)
    if (!doc || (phase === 'done' && doc.version === undefined)) {
      return undefined
    }
    return doc
  }
  const isTea = current.type === 'tea_deviation'
  const teaReport = isTea
    ? stepDocumentOf('report', teaReportStoredSchema)
    : undefined
  const teaTriage = isTea
    ? stepDocumentOf('triage', teaTriageSchema)
    : undefined
  const teaInvestigation = isTea
    ? stepDocumentOf('investigation', teaInvestigationSchema)
    : undefined
  const teaCorrection = isTea
    ? stepDocumentOf('correction', teaCorrectionStoredSchema)
    : undefined
  const teaNotification = isTea
    ? stepDocumentOf('notification', teaNotificationSchema)
    : undefined
  const teaVerification = isTea
    ? stepDocumentOf('verification', teaVerificationSchema)
    : undefined
  const isHospitering = current.type === 'hospitering'
  const hospiteringPlan = isHospitering
    ? stepDocumentOf('plan', hospiteringPlanSchema)
    : undefined
  const observation = isHospitering
    ? stepDocumentOf('observation', hospiteringTextSchema)
    : undefined
  const reflection = isHospitering
    ? stepDocumentOf('reflection', hospiteringTextSchema)
    : undefined
  const jointClosing = isHospitering
    ? stepDocumentOf('joint_closing', hospiteringJointClosingSchema)
    : undefined
  const leaderComment = isHospitering
    ? stepDocumentOf('leader_comment', hospiteringLeaderCommentSchema)
    : undefined
  const teaTeacherId = teaReport?.content?.teacherMemberId
  // The facts a meeting's `stepCheck` reads, for the moves' `blocked` and the decisions (AC-8,
  // AC-10). The entries go only to core; the page gets ids and states.
  // A TEA deviation's moves also read its trail (spec 0021, AC-7), which the full state carries.
  const fullState =
    def.stepCheck || def.sectionRequiredSinceEntry
      ? await loadCase(tx, { caseId })
      : undefined
  const facts =
    fullState?.ok === true
      ? await loadStepFacts(tx, fullState.value)
      : undefined
  const now = new Date()
  const check =
    fullState?.ok === true && facts
      ? (to: string) => def.stepCheck?.(fullState.value, to, { ...facts, now })
      : undefined
  const needsOf =
    fullState?.ok === true && def.sectionRequiredSinceEntry
      ? (to: string) => stepMoveNeeds(def, fullState.value, to)
      : undefined
  // Saved, but not since the case entered `observed` (AC-3): only a writer of it, at `observed`,
  // needs to know.
  const jointClosingResave =
    jointClosing?.canSave === true &&
    jointClosing.version !== undefined &&
    needsOf?.('closed').missingSection === 'joint_closing'
      ? true
      : undefined
  const decisions =
    isMeeting && facts && view.readsSections.includes('decisions')
      ? decisionsOf(decisionStates(facts.entries, facts.links), links)
      : undefined
  // The receipts (AC-11), for the people the viewer may see: everyone on a meeting, since its
  // `peopleReaders` is everyone; anyone else would see only their own place.
  const receipts = minutes
    ? receiptsOf({
        minutesVersion: minutes.version,
        people: view.people,
        receipts: (await loadSectionEntries(tx, caseId, minutesSection)).filter(
          (e) => e.kind === 'minutes_read',
        ),
        confirms: offered.case.includes('confirmMinutes'),
        memberId: actor.memberId,
      })
    : undefined
  // Plus whoever the saved agenda already names, who stays allowed after leaving the meeting
  // (`agendaOwnersOnMeeting`), so the form shows the saved choice instead of a blank one.
  const agendaOwnerIds = [
    ...new Set([
      current.ownerMemberId,
      ...view.people.map((p) => p.memberId),
      ...(agenda?.content?.items ?? []).flatMap((item) =>
        item.ownerMemberId ? [item.ownerMemberId] : [],
      ),
    ]),
  ]
  const partyIds = partyMemberIds(parties?.content)

  // The suggested member's status is read only for a viewer who may add them (AC-5, AC-15).
  const suggestionId = description?.suggestedAffectedMemberId
  const suggestedAffected =
    addsPeople && suggestionId
      ? affectedSuggestion({
          description: section?.content,
          people: view.people,
          suggested: await memberStatus(tx, { memberId: suggestionId }),
        })
      : undefined

  const names = await namesOf(tx, [
    current.ownerMemberId,
    ...(suggestionId ? [suggestionId] : []),
    ...view.people.map((p) => p.memberId),
    ...partyIds,
    ...(teaTeacherId ? [teaTeacherId] : []),
    ...(teaCorrection?.content?.registeredByMemberId
      ? [teaCorrection.content.registeredByMemberId]
      : []),
    ...(agenda?.content?.items ?? []).flatMap((item) =>
      item.ownerMemberId ? [item.ownerMemberId] : [],
    ),
    ...entrySections.flatMap((s) =>
      s.entries.flatMap((e) => [
        ...(e.actor.kind === 'member' ? [e.actor.memberId] : []),
        ...(e.redaction ? [e.redaction.byMemberId] : []),
      ]),
    ),
    ...memberIdsOf([...events, ...(created ? [created] : [])]),
  ])
  const members =
    offered.case.includes('changeOwner') || sendsToControl
      ? await activeMembers(tx)
      : undefined
  const ownerOptions = offered.case.includes('changeOwner')
    ? members
    : undefined
  const controllerOptions = sendsToControl
    ? members?.filter((option) => option.id !== current.ownerMemberId)
    : undefined
  const teacherOptions =
    editsDescription || addsPeople || teaReport?.canSave
      ? await activeTeachingMembers(tx)
      : undefined
  const memberOptions = parties?.canSave ? await activeMembers(tx) : undefined
  const agendaOwnerOptions = agenda?.canSave
    ? agendaOwnerIds.flatMap((id) =>
        names[id] ? [{ id, name: names[id] }] : [],
      )
    : undefined
  const hospiteringPeopleOptions =
    isHospitering &&
    current.step === 'planned' &&
    offered.case.includes('changeFlowPeople')
      ? await hospiteringPeopleOptionsOf(tx, current.category)
      : undefined
  const planCount = isHospitering
    ? await planCountOf(tx, actor, view, hospiteringPlan?.content?.purpose)
    : undefined
  const classLabel = current.classCode
    ? (await licenceClasses(tx)).find((c) => c.code === current.classCode)
        ?.label
    : undefined
  const teaCorrectors =
    isTea &&
    (offered.steps.includes(teaCorrectionPlace.step) || teaCorrection?.canSave)
      ? await teaCorrectorsOf(tx, actor.memberId, teaTeacherId)
      : undefined
  const teaSuggestions =
    isTea && current.step === 'verifying' && offered.steps.includes('closed')
      ? await teaSuggestionsOf(tx, {
          caseId,
          category: current.category,
          reportedAt: view.created?.createdAt,
          report: teaReport?.content,
          correction: teaCorrection?.content,
          causeSaved: teaInvestigation?.version !== undefined,
          checkSaved: teaVerification?.version !== undefined,
        })
      : undefined
  const value: CasePageData = {
    reference: caseReference(current.type, current.number),
    caseId: current.id,
    version: current.version,
    type: current.type,
    title: current.title,
    stage: current.stage,
    step: current.step,
    severity: current.severity,
    classLabel,
    dueOn: current.dueOn,
    category: current.category,
    ownerMemberId: current.ownerMemberId,
    description,
    entrySections,
    parties,
    assessment,
    conclusion,
    followUpDescription,
    subtasks,
    meetingPlan,
    agenda,
    minutes,
    leaderNote,
    teaReport,
    teaTriage,
    teaInvestigation,
    teaCorrection,
    teaNotification,
    teaVerification,
    teaBackfill: teaReport
      ? teaReport.content?.registrationType === 'backfill'
      : undefined,
    teaCorrectors,
    teaSuggestions,
    hospiteringPlan,
    observation,
    reflection,
    jointClosing,
    leaderComment,
    jointClosingResave,
    hospiteringCollegial:
      isHospitering && current.category === 'collegial' ? true : undefined,
    agendaOwnerOptions,
    decisions,
    receipts,
    // The same check `moveMeeting` runs: the plan's writers, on a meeting not closed or cancelled.
    canMoveMeeting:
      isMeeting && meetingPlan !== undefined
        ? offers('plan', 'saveSection') && offered.case.includes('changeDue')
        : undefined,
    // The same check `moveHospitering` runs: `changeDue`, on a hospitering not closed or cancelled.
    canMoveHospitering:
      isHospitering && offered.case.includes('changeDue') ? true : undefined,
    hospiteringPeopleOptions,
    planCount,
    people: view.people,
    suggestedAffected,
    memberOptions,
    events,
    // The newest line is the newest the viewer has seen.
    seenEventId: events[0]?.id,
    olderBeforeEventId: view.nextBeforeEventId,
    created: created ? { at: created.at, actor: created.actor } : undefined,
    offered: {
      case: offered.case,
      moves: offered.steps.map((to) =>
        movesOf(def, current.step, to, view, check, needsOf),
      ),
      description: editsDescription,
      sendToControl: sendsToControl,
    },
    ownerOptions,
    controllerOptions,
    teacherOptions,
    links,
    canSpawn: canSpawn(actor, view.target, 'follow_up').ok,
    canRedact: offered.case.includes('redact'),
    canPrint: canPrintCase(actor, view.target),
    canEscalate: canSpawn(actor, view.target, 'meeting').ok,
    today: osloDay(now),
    names,
    viewerIsReporter: view.people.some(
      (p) => p.memberId === actor.memberId && p.role === 'reporter',
    ),
    now,
  }
  return { ok: true as const, value }
}

// "Vis eldre" (AC-9): the next page of lines and their names only, so a click does not rebuild
// the whole page. A hidden case answers `not_found` like the page does.
// "Tell for årsplanen" (spec 0026, AC-7) as the page shows it; see `CasePageData.planCount`. The
// offer needs `plan.manage` (the active faglig leder) and their place as an observer, the same
// rules `countHospitering` checks again.
async function planCountOf(
  tx: Tx,
  actor: MemberActor,
  view: Pick<CaseView, 'case' | 'people'>,
  purpose: string | undefined,
): Promise<CasePageData['planCount']> {
  const current = view.case
  if (
    current.category !== 'leader' ||
    current.stage !== 'closed' ||
    current.dueOn === undefined
  ) {
    return undefined
  }
  const offers =
    can(actor, { kind: 'school', key: 'plan.manage' }).ok &&
    view.people.some(
      (p) => p.role === 'observer' && p.memberId === actor.memberId,
    )
  const teacherId = view.people.find((p) => p.role === 'observed')?.memberId
  const year = Number(current.dueOn.slice(0, 4))
  const read = await hospiteringPlanLines(tx, {
    caseId: current.id,
    year,
    memberId: teacherId,
    withLines: offers,
  })
  if (read.counted) return { kind: 'counted', topic: read.counted.topic }
  if (!offers || teacherId === undefined) return undefined
  return {
    kind: 'offer',
    year,
    hasPlan: read.plan !== undefined,
    closed: read.plan?.closed ?? false,
    teacherId,
    lines: read.lines.map((l) => ({
      id: l.id,
      topic: l.topic,
      periodStart: l.periodStart,
      periodEnd: l.periodEnd,
    })),
    note: purpose ?? '',
  }
}

// Who "Endre deltakere" may name (spec 0026, AC-4), by AC-2's roles: the active members, whose
// role every member may read, as on "Ny hospitering".
async function hospiteringPeopleOptionsOf(
  tx: Tx,
  category: string | undefined,
): Promise<CasePageData['hospiteringPeopleOptions']> {
  const members = await activeMembers(tx)
  const leaderId = await activeLeaderId(tx)
  const roles = await memberStatuses(
    tx,
    members.map((option) => option.id),
  )
  const withRoles = (allowed: readonly MemberRole[]) =>
    members.filter((option) => {
      const role = roles[option.id]?.role
      return role !== undefined && allowed.includes(role)
    })
  const leader = members.find((option) => option.id === leaderId)
  return {
    ...(category === 'leader' && leader ? { leader } : {}),
    observable: withRoles(hospiteringObservedRoles),
    observers: withRoles(
      category === 'leader'
        ? ['deputy_lead']
        : hospiteringCollegialObserverRoles,
    ),
  }
}

// Every line of "Historikk" the member may read, oldest first, 200 per read until the timeline is
// done, with their names and the case's full target: the case printout (spec 0036, AC-13). The
// target stays on the server. A hidden case gives none.
export async function allCaseLines(
  tx: Tx,
  actor: MemberActor,
  caseId: string,
): Promise<
  | {
      readonly target: CaseTarget
      readonly lines: readonly TimelineLine[]
      readonly names: Readonly<Record<string, string>>
    }
  | undefined
> {
  const linked = linkedCases(await listCaseLinks(tx, { caseId }))
  let target: CaseTarget | undefined
  let after: string | undefined
  const lines: TimelineLine[] = []
  // One read after another: a transaction is one connection.
  for (;;) {
    const read = await readCase(tx, {
      caseId,
      actor,
      limit: printPage,
      ...(after ? { afterEventId: after } : {}),
    })
    if (!read.ok) return undefined
    target ??= read.value.target
    lines.push(...read.value.events.map((e) => lineOf(e, linked)))
    after = read.value.nextAfterEventId
    if (!after) break
  }
  if (!target) return undefined
  return { target, lines, names: await namesOf(tx, memberIdsOf(lines)) }
}

export async function olderCaseLinesAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly caseId: string
  readonly beforeEventId: string
}>) {
  const read = await readCase(tx, {
    caseId: data.caseId,
    actor,
    newestFirst: true,
    limit: historyPage,
    beforeEventId: data.beforeEventId,
  })
  if (!read.ok) return notFound
  const linked = linkedCases(await listCaseLinks(tx, { caseId: data.caseId }))
  const events = read.value.events.map((e) => lineOf(e, linked))
  return {
    ok: true as const,
    value: {
      events,
      names: await namesOf(tx, memberIdsOf(events)),
      olderBeforeEventId: read.value.nextBeforeEventId,
    },
  }
}

// What a refused save needs (AC-13): the newer version to save against, and the lines written
// since the form loaded, newest first, through the same view as the page.
export type StaleData = {
  readonly version: number
  readonly seenEventId: string | undefined
  readonly descriptionVersion: number | undefined
  readonly lines: readonly TimelineLine[]
  readonly names: Readonly<Record<string, string>>
}

export async function staleOf(
  tx: Tx,
  answer: StaleAnswer,
  seenEventId: string | undefined,
): Promise<{ ok: false; error: 'stale'; stale: StaleData }> {
  const { current, events } = answer.stale
  const linked = linkedCases(
    await listCaseLinks(tx, { caseId: current.case.id }),
  )
  const lines = events.map((e) => lineOf(e, linked)).reverse()
  return {
    ok: false,
    error: 'stale',
    stale: {
      version: current.case.version,
      seenEventId: lines[0]?.id ?? seenEventId,
      descriptionVersion: current.sections.find((s) => s.key === 'description')
        ?.version,
      lines,
      names: await namesOf(tx, memberIdsOf(lines)),
    },
  }
}

export type MoveData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  // A step of the type, or `cancel` or `reopen`.
  readonly to: string
  readonly noteId?: string
  readonly note?: string
  readonly reason?: string
}

// AC-10, AC-11: one `updateCase` call, the move and its note in one transaction. `can` checks
// the declared action, and `canChange` the note too.
export async function moveCaseAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<MoveData>) {
  const target: MoveTarget =
    data.to === 'cancel' || data.to === 'reopen'
      ? { kind: data.to }
      : { kind: 'step', to: data.to }
  if (data.note !== undefined && data.noteId === undefined) {
    return { ok: false as const, error: 'invalid_content' as const }
  }
  const note =
    data.note !== undefined && data.noteId !== undefined
      ? { id: data.noteId, text: data.note }
      : undefined
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    replay: note ? { id: note.id, kind: 'note_added' } : undefined,
    action:
      target.kind === 'step' ? { key: 'changeStep' } : { key: target.kind },
    // A type with a `stepCheck` (a meeting, spec 0020 AC-10) has its facts loaded here, under
    // the row lock `updateCase` took and after `can` passed.
    act: async (state) =>
      moveWithNote(
        state,
        {
          target,
          expectedVersion: data.expectedVersion,
          reason: data.reason,
          note,
          facts:
            target.kind === 'step' ? await loadStepFacts(tx, state) : undefined,
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return {
    ok: true as const,
    value: {
      step: result.value.case.step,
      stage: result.value.case.stage,
      // A controller's move out of control takes them off the case (spec 0019, AC-6), and then
      // they may no longer see it, so the page goes elsewhere instead of reloading it.
      visible: (await loadCase(tx, { caseId: data.caseId })).ok,
    },
  }
}

export type FieldsData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  readonly fields: CaseFieldsChange
}

function changedFields(fields: CaseFieldsChange): ChangeableField[] {
  return [
    ...(fields.severity !== undefined ? (['severity'] as const) : []),
    ...(fields.category !== undefined ? (['category'] as const) : []),
    ...(fields.ownerMemberId !== undefined ? (['owner'] as const) : []),
    ...(fields.dueOn !== undefined ? (['due'] as const) : []),
  ]
}

// AC-12: "Ansvar og frist", through `updateCase`. The form sends only what differs from what it
// loaded, so `can` checks exactly the fields that change. The description has its own save,
// `saveCaseSection` (spec 0018, AC-4).
export async function updateCaseFieldsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<FieldsData>) {
  const { fields } = data
  const keys = changedFields(fields)
  // A reason only goes with a due date change, so on its own there is nothing to save.
  if (keys.length === 0) {
    return { ok: true as const, value: { version: data.expectedVersion } }
  }
  // A TEA deviation's title follows its error type and class (issue 164).
  const ctx = { now: new Date(), actor: timelineActor(actor), derivedTitle }
  const { ownerMemberId } = fields
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'changeFields', fields: keys },
    // The owner's status is read only once `can` passed, so it tells nobody else whether a
    // member id exists. A category or owner change on a type that limits its creators'
    // categories also reads the role of the owner the case will have (spec 0020, AC-2).
    act: async (state) => {
      // A meeting's date moves only with "Flytt møtet" (spec 0020, AC-7), a hospitering's only
      // with "Flytt hospiteringen" (spec 0026, AC-5).
      if (
        (state.case.type === 'meeting' || state.case.type === 'hospitering') &&
        fields.dueOn !== undefined
      ) {
        return err('field_not_allowed')
      }
      const owner =
        ownerMemberId !== undefined
          ? await memberStatus(tx, { memberId: ownerMemberId })
          : undefined
      const limits =
        (fields.category !== undefined || ownerMemberId !== undefined) &&
        caseTypeOf(state.case.type).creatorCategories !== undefined
      const ownerRole = limits
        ? ownerMemberId !== undefined
          ? owner?.role
          : (await memberStatus(tx, { memberId: state.case.ownerMemberId }))
              ?.role
        : undefined
      return changeFields(
        state,
        {
          expectedVersion: data.expectedVersion,
          severity: fields.severity,
          category: fields.category,
          ownerMemberId,
          owner,
          ownerRole,
          dueOn: fields.dueOn,
          reason: fields.reason,
        },
        ctx,
      )
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { version: result.value.case.version } }
}

export type SectionData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly key: string
  readonly content: Record<string, unknown>
  // The section version the form loaded; none for a first save.
  readonly expectedSectionVersion?: number
}

// Spec 0018, AC-4: every document section of a deviation saves here. `can` checks the section's
// writers, core the section's schema and the description's own rules (`date_in_future` against
// today in Europe/Oslo, a newly suggested teacher). The suggested member is read only after
// `can` passed. A follow up's "Beskrivelse" and "Deloppgaver" save here too (spec 0019, AC-3,
// AC-4), through `saveFollowUpDocument`: a tick's `doneOn` is today by this server's clock, and a
// repeated tick writes nothing. A meeting's "Dagsorden", "Referat" and "Leders notat" save here
// too (spec 0020, AC-4, AC-5), through `saveMeetingDocument`. Any save whose content equals the
// saved version writes nothing.
export async function saveCaseSectionAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<SectionData>) {
  // A TEA deviation's title follows the training date in "Meldingen" (issue 164).
  const ctx = { now: new Date(), actor: timelineActor(actor), derivedTitle }
  const suggestion = uuid.safeParse(data.content.suggestedAffectedMemberId)
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'saveSection', section: data.key },
    act: async (state) => {
      if (state.case.type === 'follow_up') {
        return saveFollowUpDocument(
          state,
          {
            key: data.key,
            content: data.content,
            expectedVersion: data.expectedSectionVersion,
          },
          ctx,
        )
      }
      if (state.case.type === 'meeting') {
        // "Tid og sted" moves only with "Flytt møtet" (spec 0020, AC-7), with the date.
        if (data.key === 'plan') return err('unknown_section')
        return saveMeetingDocument(
          state,
          {
            key: data.key,
            content: data.content,
            expectedVersion: data.expectedSectionVersion,
          },
          ctx,
        )
      }
      // A hospitering's sections (spec 0026, AC-3), the plan with its spot check rule.
      if (state.case.type === 'hospitering') {
        return saveHospiteringDocument(
          state,
          {
            key: data.key,
            content: data.content,
            expectedVersion: data.expectedSectionVersion,
          },
          ctx,
        )
      }
      // A TEA deviation's sections (spec 0021, AC-4), "Meldingen" with the status of the teacher
      // it names, read only after `can` passed.
      if (state.case.type === 'tea_deviation') {
        const teacher = uuid.safeParse(data.content.teacherMemberId)
        return saveTeaDocument(
          state,
          {
            key: data.key,
            content: data.content,
            expectedVersion: data.expectedSectionVersion,
            teacher:
              data.key === 'report' && teacher.success
                ? await memberStatus(tx, { memberId: teacher.data })
                : undefined,
          },
          ctx,
        )
      }
      if (state.case.type !== 'deviation') return err('unknown_section')
      return saveDeviationDocument(
        state,
        {
          key: data.key,
          content: data.content,
          expectedVersion: data.expectedSectionVersion,
          suggested: suggestion.success
            ? await memberStatus(tx, { memberId: suggestion.data })
            : undefined,
          partyMembers:
            data.key === 'parties'
              ? await memberStatuses(
                  tx,
                  partyMemberIds(data.content).filter(
                    (id) => uuid.safeParse(id).success,
                  ),
                )
              : undefined,
        },
        ctx,
      )
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return {
    ok: true as const,
    // None for a save that changed nothing (spec 0020, AC-4): no new version was written.
    value: { sectionVersion: result.value.sections?.[0]?.version },
  }
}

export type MoveMeetingData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  // The `plan` version the dialog loaded; none when no plan was saved.
  readonly expectedPlanVersion?: number
  readonly dueOn: string
  readonly plan: {
    readonly startsAt: string
    readonly durationMinutes: number
    readonly place?: string
    readonly purpose?: string
  }
  readonly reason?: string
}

// "Flytt møtet" (spec 0020, AC-7): core's `meetingMove`, one change with the due change and the
// `plan` save, through `updateCase`. `can` checks the plan's writers, and `canChange` the date
// change (`changeDue`, a leader or the owner) it carries.
export async function moveMeetingAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<MoveMeetingData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'saveSection', section: 'plan' },
    act: (state) =>
      meetingMove(
        state,
        {
          expectedVersion: data.expectedVersion,
          expectedPlanVersion: data.expectedPlanVersion,
          dueOn: data.dueOn,
          plan: data.plan,
          reason: data.reason,
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { version: result.value.case.version } }
}

export type SaveMinutesData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly expectedVersion: number
  // The minutes version the form loaded; none for a first save.
  readonly expectedSectionVersion?: number
  readonly content: Record<string, unknown>
  readonly close: boolean
}

// "Lagre referat og lukk" (spec 0020, AC-10): core's `meetingSaveMinutes` with the decisions and
// their links loaded under the row lock, through `updateCase`. When nothing blocks it saves and
// closes in one change; with decisions still open it saves alone and answers how many are open,
// which the page shows. `can` checks the minutes' writers, and `canChange` the close it carries.
export async function saveMinutesAndCloseAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<SaveMinutesData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  let open = 0
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'saveSection', section: 'minutes' },
    act: async (state) => {
      if (state.case.type !== 'meeting') return err('unknown_section')
      const facts: StepFacts = (await loadStepFacts(tx, state)) ?? {
        entries: [],
        links: [],
      }
      const saved = meetingSaveMinutes(
        state,
        {
          content: data.content,
          expectedSectionVersion: data.expectedSectionVersion,
          expectedVersion: data.expectedVersion,
          close: data.close,
        },
        facts,
        ctx,
      )
      if (!saved.ok) return saved
      open = saved.value.openDecisions.length
      return { ok: true as const, value: saved.value.change }
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return {
    ok: true as const,
    value: {
      sectionVersion: result.value.sections?.[0]?.version,
      closed: result.value.case.stage === 'closed',
      openDecisions: open,
    },
  }
}

export type ConfirmMinutesData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  // Made by the page, so a repeated click finds the first receipt.
  readonly receiptId: string
  // The minutes version the page showed.
  readonly sectionVersion: number
}

// "Jeg har lest referatet" (spec 0020, AC-11): core's `confirmMinutesRead` with the receipts
// loaded under the row lock `updateCase` took, after `can` passed `confirmMinutes` (a current
// participant, also on a closed meeting). A repeat of the same click answers the first receipt
// (`replay` on its id); a second confirm of the same version writes nothing; a changed version is
// `stale`, and the page reloads to show the new minutes.
export async function confirmMinutesAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<ConfirmMinutesData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    replay: { id: data.receiptId, kind: 'minutes_read' },
    action: { key: 'confirmMinutes' },
    act: async (state) =>
      confirmMinutesRead(
        state,
        {
          id: data.receiptId,
          sectionVersion: data.sectionVersion,
          receipts: (
            await loadSectionEntries(tx, state.case.id, minutesSection)
          ).filter((e) => e.kind === 'minutes_read'),
        },
        ctx,
      ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { replayed: result.value.replayed } }
}

// The choices on Meld avvik (spec 0007, AC-1; spec 0018, AC-3, AC-6): the licence classes in
// their own order, the teachers a report may concern, and today in Europe/Oslo by the server's
// clock, the default and the latest "Når skjedde det?".
export async function reportOptionsAction({
  tx,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  return {
    ok: true as const,
    value: {
      classes: await licenceClasses(tx),
      teachers: await activeTeachingMembers(tx),
      today: osloDay(new Date()),
    },
  }
}
