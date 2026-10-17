import { can, timelineActor } from '@gront-lys/core/access'
import {
  caseListPageSize,
  caseReference,
  type MeetingListCursor,
  type MeetingListRow,
  meeting,
  meetingCreate,
  meetingListRow,
  meetingParticipantIds,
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
  type MemberOption,
  meetingStartTimes,
  memberNames,
  memberStatuses,
} from '@gront-lys/db'
import type { z } from 'zod'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The meeting server function bodies (spec 0020), run by `schoolHandler` inside the school's
// transaction after the school action's check.

export type NewMeetingData = z.output<typeof newMeetingForm> & {
  readonly slug: string
}

// "Nytt møte" (AC-3): the meeting, its organiser as reporter and owner, its participants, its
// "Tid og sted" and its "Dagsorden" in one write, with the form's id for repeats (the form made
// the agenda item ids too, so a repeat sends the same ones). The participants' status and role
// are read under the organiser's RLS (every member sees who is active, as on "Nytt tiltak"), and
// the class's area for a deputy organiser (AC-2), before core checks them; `createCaseRecord`
// then runs `can` with the category, so office creates only its two kinds (`forbidden`).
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
    build: () =>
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

export type MeetingOptions = {
  // The kinds this organiser may create: office sees only "Personalmøte" and "Annet" (AC-2).
  readonly categories: readonly string[]
  // Every active member but the organiser, who is on the meeting already (AC-3).
  readonly members: readonly MemberOption[]
  readonly classes: readonly ClassOption[]
  // A deputy lead gives a class in their area for a pedagogical meeting (AC-2).
  readonly classNeededForPedagogical: boolean
  readonly today: string
}

// What "Nytt møte" offers, only to a role that may create a meeting: `case.create` admits every
// role, and the roster is no one else's business. Today is the Oslo date of the server's clock.
export async function meetingOptionsAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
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
  const value: MeetingOptions = {
    categories: meeting.categories.filter((category) => creates(category)),
    members,
    classes: await licenceClasses(tx),
    classNeededForPedagogical: actor.role === 'deputy_lead',
    today: osloDay(new Date()),
  }
  return { ok: true as const, value }
}

export type MeetingList = {
  readonly rows: readonly MeetingListRow[]
  readonly next: MeetingListCursor | undefined
  readonly canCreate: boolean
  // Whether the viewer sees any meeting at all, for the empty state; only asked on page one.
  readonly anyVisible: boolean | undefined
  readonly today: string
}

// "Møter", "Kommende" (AC-14): every open meeting the viewer may see, oldest date first, 50 a
// page with a keyset on the date and the number. RLS decides every row (a teacher sees the
// meetings they organise or take part in, plus a `team` meeting); the list reads `plan.startsAt`
// and the participants' names, and nothing else beyond the spine. Today is the Oslo date of this
// edge's clock, passed to core as a value.
export async function listMeetingsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<{
  readonly slug: string
  readonly after?: MeetingListCursor | undefined
}>) {
  const today = osloDay(new Date())
  const page = await listCases(tx, {
    type: 'meeting',
    filters: { status: 'open', severity: [] },
    after: undefined,
    limit: caseListPageSize,
    dueOrder: { direction: 'asc', after: data.after },
  })
  const starts = await meetingStartTimes(
    tx,
    page.cases.map((c) => c.number),
  )
  const names = await memberNames(tx, meetingParticipantIds(page.cases))
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'meeting' })
      : undefined
  const value: MeetingList = {
    rows: page.cases.map((listed) =>
      meetingListRow(
        actor,
        { listed, startsAt: starts.get(listed.number), names },
        today,
      ),
    ),
    next: page.nextDue,
    canCreate: meeting.creators.includes(actor.role),
    anyVisible,
    today,
  }
  return { ok: true as const, value }
}
