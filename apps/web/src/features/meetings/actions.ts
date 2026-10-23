import {
  type AccessActor,
  can,
  canSpawn,
  caseTarget,
  caseView,
  timelineActor,
} from '@gront-lys/core/access'
import {
  type CasePersonRole,
  type CaseState,
  caseListMe,
  caseListPageSize,
  caseReference,
  type MeetingListCursor,
  type MeetingListFilters,
  type MeetingListRow,
  type MeetingListStep,
  meeting,
  meetingCaseListFilters,
  meetingCreate,
  meetingListRow,
  meetingListStatus,
  meetingListStepsOf,
  meetingParticipantIds,
  meetingReadCountNumbers,
  type newMeetingForm,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  activeMembers,
  anyCases,
  areaOf,
  type ClassOption,
  createCaseRecord,
  licenceClasses,
  listCases,
  loadCase,
  type MemberOption,
  meetingReadCounts,
  meetingStartTimes,
  memberNames,
  memberStatuses,
  type Tx,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The meeting server function bodies (spec 0020), run by `schoolHandler` inside the school's
// transaction after the school action's check.

export type NewMeetingData = z.output<typeof newMeetingForm> & {
  readonly slug: string
  // "Ta opp i møte" (AC-13): the deviation the meeting is made from.
  readonly sourceCaseId?: string | undefined
}

// "Nytt møte" (AC-3): the meeting, its organiser as reporter and owner, its participants, its
// "Tid og sted" and its "Dagsorden" in one write, with the form's id for repeats (the form made
// the agenda item ids too, so a repeat sends the same ones). The participants' status and role
// are read under the organiser's RLS (every member sees who is active, as on "Nytt tiltak"), and
// the class's area for a deputy organiser (AC-2), before core checks them; `createCaseRecord`
// then runs `can` with the category, so office creates only its two kinds (`forbidden`).
// Made from a deviation (AC-13), `createCaseRecord` locks and loads it first (`not_found` when
// hidden), runs `canSpawn` on it (a leader of it, `forbidden`, then `cannot_spawn`), and core
// takes the audience from that locked row, so a meeting from a `restricted` deviation is
// `restricted`, and links the meeting to it with `link_added` on both, in the same transaction.
export async function createMeetingAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<NewMeetingData>) {
  const area = await areaOf(tx, data.classCode)
  if (!area.ok) return { ok: false as const, error: area.error }
  const participants = await memberStatuses(tx, data.participantMemberIds)
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const created = await createCaseRecord(tx, {
    id: data.id,
    type: 'meeting',
    actor,
    source:
      data.sourceCaseId === undefined
        ? undefined
        : { caseId: data.sourceCaseId },
    build: (source: CaseState | undefined) =>
      meetingCreate(
        {
          id: data.id,
          title: data.title,
          organiserMemberId: actor.memberId,
          organiser: { role: actor.role, deputyAreas: actor.deputyAreas },
          category: data.category,
          dueOn: data.dueOn,
          classCode: data.classCode,
          classArea: area.value,
          plan: {
            startsAt: data.startsAt,
            durationMinutes: data.durationMinutes,
            place: data.place,
            purpose: data.purpose,
          },
          participantMemberIds: data.participantMemberIds,
          participants,
          agenda: data.agenda,
          source: source
            ? { caseId: source.case.id, audience: source.case.audience }
            : undefined,
        },
        ctx,
      ),
  })
  if (!created.ok) return { ok: false as const, error: created.error }
  return {
    ok: true as const,
    value: { reference: caseReference('meeting', created.value.number) },
  }
}

// What "Ta opp i møte" fills in from the deviation (AC-13): its class, and as participants its
// `affected` people (a hospitering's `observed`, `participantRole`) who are still active members (other than the organiser), read under the
// organiser's RLS and through `caseView`, so it names only people the organiser may see; and
// whether it is `restricted`, which the meeting then is too.
export type MeetingSource = {
  readonly caseId: string
  // The source's type, for its words: a deviation or a hospitering (spec 0026, AC-9).
  readonly type: string
  readonly reference: string
  readonly title: string
  readonly classCode?: string
  readonly participantMemberIds: readonly string[]
  readonly restricted: boolean
}

export type MeetingOptions = {
  // The kinds this organiser may create: office sees only "Personalmøte" and "Annet" (AC-2).
  readonly categories: readonly string[]
  // Every active member but the organiser, who is on the meeting already (AC-3).
  readonly members: readonly MemberOption[]
  readonly classes: readonly ClassOption[]
  // A deputy lead gives a class in their area for a pedagogical meeting (AC-2).
  readonly classNeededForPedagogical: boolean
  readonly today: string
  readonly source?: MeetingSource
}

// Whose places on the source become the meeting's participants: a deviation's `affected`, a
// hospitering's `observed` (spec 0026, AC-9).
function participantRole(type: string): CasePersonRole {
  return type === 'hospitering' ? 'observed' : 'affected'
}

async function escalationSource(
  tx: Tx,
  actor: AccessActor,
  caseId: string,
  members: readonly MemberOption[],
) {
  const loaded = await loadCase(tx, { caseId })
  if (!loaded.ok) return loaded
  const state = loaded.value
  const spawn = canSpawn(actor, caseTarget(state), 'meeting')
  if (!spawn.ok) return spawn
  const view = caseView(actor, {
    state,
    events: [],
    shareEvents: [],
    everPersonIds: [],
  })
  const active = new Set(members.map((member) => member.id))
  const value: MeetingSource = {
    caseId: state.case.id,
    type: state.case.type,
    reference: caseReference(state.case.type, state.case.number),
    title: state.case.title,
    ...(state.case.classCode === undefined
      ? {}
      : { classCode: state.case.classCode }),
    participantMemberIds: [
      ...new Set(
        view.people
          .filter(
            (p) =>
              p.role === participantRole(state.case.type) &&
              active.has(p.memberId),
          )
          .map((p) => p.memberId),
      ),
    ],
    restricted: state.case.audience === 'restricted',
  }
  return { ok: true as const, value }
}

// What "Nytt møte" offers, only to a role that may create a meeting: `case.create` admits every
// role, and the roster is no one else's business. Today is the Oslo date of the server's clock.
// With `sourceCaseId` ("Ta opp i møte", AC-13) it also answers the prefill, or the deviation's
// refusal: `not_found` when the organiser cannot see it, `forbidden` when they do not lead it,
// `cannot_spawn` for a type that spawns no meetings.
export async function meetingOptionsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly sourceCaseId?: string | undefined
}>) {
  const creates = (category?: string) =>
    can(actor, {
      kind: 'create',
      type: 'meeting',
      audience: meeting.defaultAudience,
      area: undefined,
      ownerIsDefault: true,
      category,
    }).ok
  if (!creates()) return { ok: false as const, error: 'forbidden' as const }
  const members = (await activeMembers(tx)).filter(
    (option) => option.id !== actor.memberId,
  )
  const from = data.sourceCaseId
    ? await escalationSource(tx, actor, data.sourceCaseId, members)
    : undefined
  if (from && !from.ok) return { ok: false as const, error: from.error }
  const value: MeetingOptions = {
    categories: meeting.categories.filter((category) => creates(category)),
    members,
    classes: await licenceClasses(tx),
    classNeededForPedagogical: actor.role === 'deputy_lead',
    today: osloDay(new Date()),
    ...(from ? { source: from.value } : {}),
  }
  return { ok: true as const, value }
}

export type MeetingList = {
  readonly rows: readonly MeetingListRow[]
  readonly next: MeetingListCursor | undefined
  // The filters as applied: a status outside the tab reads as every step of it, and a "Deltaker"
  // id the list does not offer as every meeting.
  readonly filters: MeetingListFilters
  // "Status" under this tab.
  readonly steps: readonly MeetingListStep[]
  readonly categories: readonly string[]
  // "Deltaker" beyond "Meg" and "Alle": every active member, only for the roles who may create a
  // meeting and so see the roster on "Nytt møte" already; none for everyone else.
  readonly members: readonly MemberOption[] | undefined
  readonly canCreate: boolean
  // Whether the viewer sees any meeting at all, for the empty state; only asked on page one.
  readonly anyVisible: boolean | undefined
  readonly today: string
  // When the list was read, so a row's countdown counts days the way the server did.
  readonly now: Date
}

export type MeetingListData = MeetingListFilters & {
  readonly slug: string
  readonly after?: MeetingListCursor | undefined
}

// "Møter" (AC-14): "Kommende", every open meeting the viewer may see, the earliest date first,
// or "Tidligere", every closed or cancelled one, the latest first, 50 a page with a keyset on the
// date and the number, filtered by "Hva slags", "Deltaker" and "Status" in SQL. RLS decides every
// row (a teacher sees the meetings they organise or take part in, plus a `team` meeting); the
// list reads `plan.startsAt`, the participants' names and, for the closed meetings, the receipt
// counts in one query per page, and nothing else beyond the spine. Today is the Oslo date of this
// edge's clock, passed to core as a value.
export async function listMeetingsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<MeetingListData>) {
  const now = new Date()
  const today = osloDay(now)
  const canCreate = meeting.creators.includes(actor.role)
  const members = canCreate ? await activeMembers(tx) : undefined
  const participant =
    data.participant === caseListMe ||
    members?.some((o) => o.id === data.participant)
      ? data.participant
      : undefined
  const applied: MeetingListFilters = {
    tab: data.tab,
    status: meetingListStatus(data),
    participant,
    category: data.category,
  }
  const query = meetingCaseListFilters(applied, actor)
  const page = await listCases(tx, {
    type: 'meeting',
    filters: query.filters,
    after: undefined,
    limit: caseListPageSize,
    dueOrder: { direction: query.direction, after: data.after },
  })
  const starts = await meetingStartTimes(
    tx,
    page.cases.map((c) => c.number),
  )
  const reads = await meetingReadCounts(tx, meetingReadCountNumbers(page.cases))
  const names = await memberNames(tx, meetingParticipantIds(page.cases))
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'meeting' })
      : undefined
  const value: MeetingList = {
    rows: page.cases.map((listed) =>
      meetingListRow(
        actor,
        {
          listed,
          startsAt: starts.get(listed.number),
          names,
          reads: reads.get(listed.number),
        },
        today,
      ),
    ),
    next: page.nextDue,
    filters: applied,
    steps: meetingListStepsOf(applied.tab),
    categories: meeting.categories,
    members,
    canCreate,
    anyVisible,
    today,
    now,
  }
  return { ok: true as const, value }
}
