import { z } from 'zod'
import { defineCaseType } from '../define.ts'
import { meetingReopenStep, meetingStepCheck } from '../meeting.ts'
import { caseText } from '../values.ts'

// The value lists of a meeting (spec 0020, AC-1). Their words live in the UI, keyed by these.
export const meetingCategories = [
  'guidance',
  'follow_up',
  'debrief',
  'clarification',
  'escalated_deviation',
  'all_staff',
  'other',
] as const

export type MeetingCategory = (typeof meetingCategories)[number]

// The two kinds of meeting that are not pedagogical (AC-2): the only ones office may create, and
// the only ones a deputy lead may create without a class in their area.
export const meetingAdministrativeCategories = [
  'all_staff',
  'other',
] as const satisfies readonly MeetingCategory[]

// "Varighet" in minutes (AC-3): 60 unless the organiser says otherwise.
export const meetingDuration = { default: 60, min: 15, max: 480 } as const

// "Deltakere" at create takes one or more members (AC-3); this only bounds the input.
export const maxMeetingParticipants = 100

// "Klokkeslett" as HH:MM on a 24 hour clock.
export const meetingTimePattern = /^([01][0-9]|2[0-3]):[0-5][0-9]$/
export const meetingTimeSchema = z.string().regex(meetingTimePattern)

// The `plan` section (AC-4): when the meeting starts, how long it lasts, where it is and what it
// is for. The date is the case's due date, so it lives on the spine, not here.
export const meetingPlanSchema = z.object({
  startsAt: meetingTimeSchema,
  durationMinutes: z
    .number()
    .int()
    .min(meetingDuration.min)
    .max(meetingDuration.max),
  place: caseText(200).optional(),
  purpose: caseText(500).optional(),
})

export type MeetingPlan = z.output<typeof meetingPlanSchema>

// At most this many agenda items on one meeting (AC-4), as a follow up's subtasks.
export const maxMeetingAgendaItems = 30

function uniqueIds(items: readonly { readonly id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

// One agenda item (AC-4). `id` is a uuid the form makes, so editing, removing or moving one item
// never changes another's identity, and a replayed create writes the same ids. `ownerMemberId`
// is who brings the item, one of the meeting's own people (`saveMeetingDocument`).
export const meetingAgendaItemSchema = z.object({
  id: z.uuid(),
  text: caseText(500),
  ownerMemberId: z.uuid().optional(),
})

// "Dagsorden" (AC-4): one document, so every edit is a whole-section save against its version.
export const meetingAgendaSchema = z.object({
  items: z
    .array(meetingAgendaItemSchema)
    .max(maxMeetingAgendaItems)
    .refine(uniqueIds, { message: 'duplicate agenda item id' }),
})

// One decision (AC-4): an entry, never edited. A correction is a new entry pointing back, which
// keeps or changes `needsFollowUp` (spec 0003).
export const meetingDecisionSchema = z.object({
  text: caseText(2000),
  needsFollowUp: z.boolean(),
})

// "Referat" (AC-4): the summary is required, the main points and the conclusion are not.
export const meetingMinutesSchema = z.object({
  summary: caseText(10000),
  mainPoints: caseText(10000).optional(),
  conclusion: caseText(4000).optional(),
})

// "Leders notat" (AC-5): read and written by a leader of the meeting only.
export const meetingLeaderNoteSchema = z.object({ text: caseText(10000) })

export type MeetingAgendaItem = z.output<typeof meetingAgendaItemSchema>
export type MeetingAgenda = z.output<typeof meetingAgendaSchema>
export type MeetingDecision = z.output<typeof meetingDecisionSchema>
export type MeetingMinutes = z.output<typeof meetingMinutesSchema>
export type MeetingLeaderNote = z.output<typeof meetingLeaderNoteSchema>

// A meeting (møte): planned, held and closed on one timeline, with the meeting date as the case's
// due date (spec 0020). Everyone who sees it reads the plan, the agenda, the decisions, the
// minutes and the people; the organiser (the owner) and leaders write them. Only a leader of the
// meeting reads or writes the leader note, so an office organiser never sees it. A planned meeting is the organiser's own, so it never waits in
// other leaders' inboxes.
export const meeting = defineCaseType({
  key: 'meeting',
  prefix: 'MØT',
  dateKind: 'date',
  steps: {
    planned: { stage: 'new', next: ['held', 'closed'] },
    held: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'planned',
  // `planned` while the date is after today, else `held` (AC-7): a closed meeting is never dated
  // after today, so it reopens to `held`; a cancelled future meeting reopens to `planned`.
  reopenStep: meetingReopenStep,
  reasonRequired: [],
  // Closing needs the minutes, from `held` and from `planned` (AC-10).
  sectionRequired: [
    { from: 'held', to: 'closed', section: 'minutes' },
    { from: 'planned', to: 'closed', section: 'minutes' },
  ],
  // Never held or closed before its date, never closed with an open decision (AC-7, AC-10).
  stepCheck: meetingStepCheck,
  inboxLeadersSeeNew: false,
  // Decisions become follow ups (AC-8).
  spawns: ['follow_up'],
  categories: meetingCategories,
  fields: {
    title: 'required',
    severity: 'absent',
    class: 'optional',
    // "Dato": the meeting date, which may be in the past for a meeting recorded afterwards, so
    // `refusePastDue` is not set (AC-3).
    due: 'required',
    category: 'required',
  },
  personRoles: ['reporter', 'participant'],
  // The organiser owns their own meeting, office and deputy leads included (AC-2).
  defaultOwner: 'creator',
  creators: ['faglig_leder', 'deputy_lead', 'office'],
  // Office plans staff meetings and "other" only, never a pedagogical one (AC-2).
  creatorCategories: { office: meetingAdministrativeCategories },
  defaultAudience: 'standard',
  notesReaders: ['leader', 'owner'],
  peopleReaders: ['everyone'],
  sections: {
    plan: {
      kind: 'document',
      schema: meetingPlanSchema,
      readers: ['everyone'],
      writers: ['leader', 'owner'],
    },
    agenda: {
      kind: 'document',
      schema: meetingAgendaSchema,
      readers: ['everyone'],
      writers: ['leader', 'owner'],
    },
    decisions: {
      kind: 'entries',
      schema: meetingDecisionSchema,
      readers: ['everyone'],
      writers: ['leader', 'owner'],
    },
    minutes: {
      kind: 'document',
      schema: meetingMinutesSchema,
      readers: ['everyone'],
      writers: ['leader', 'owner'],
    },
    leader_note: {
      kind: 'document',
      schema: meetingLeaderNoteSchema,
      readers: ['leader'],
      writers: ['leader'],
    },
  },
})

// Who may bring an agenda item (AC-4): the meeting's owner or one of its people (the organiser
// and the participants), so an item never names someone who is not on the meeting. Someone the
// saved agenda already names stays allowed after they leave the meeting (another owner, a
// participant removed), so the agenda never becomes unsavable; nobody else off the meeting is.
export function agendaOwnersOnMeeting(
  agenda: MeetingAgenda,
  meeting: {
    readonly ownerMemberId: string
    readonly people: readonly { readonly memberId: string }[]
    readonly savedAgenda?: MeetingAgenda
  },
): boolean {
  const on = new Set([
    meeting.ownerMemberId,
    ...meeting.people.map((p) => p.memberId),
  ])
  const named = new Set(
    (meeting.savedAgenda?.items ?? []).flatMap((item) =>
      item.ownerMemberId === undefined ? [] : [item.ownerMemberId],
    ),
  )
  return agenda.items.every(
    (item) =>
      item.ownerMemberId === undefined ||
      on.has(item.ownerMemberId) ||
      named.has(item.ownerMemberId),
  )
}

// Whether a category needs a deputy organiser to give a class in their area (AC-2).
export function isPedagogicalMeeting(category: string): boolean {
  return !(meetingAdministrativeCategories as readonly string[]).includes(
    category,
  )
}

// "Referat mangler" (AC-14): an open meeting whose date is before today in Europe/Oslo.
export function minutesMissing(
  meeting: { readonly stage: string; readonly dueOn: string | undefined },
  today: string,
): boolean {
  return (
    (meeting.stage === 'new' || meeting.stage === 'in_progress') &&
    meeting.dueOn !== undefined &&
    meeting.dueOn < today
  )
}
