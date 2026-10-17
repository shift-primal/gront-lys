import { z } from 'zod'
import { defineCaseType } from '../define.ts'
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

// A meeting (møte): planned, held and closed on one timeline, with the meeting date as the case's
// due date (spec 0020). Everyone who sees it reads the plan and the people; the organiser (the
// owner) and leaders write it. A planned meeting is the organiser's own, so it never waits in
// other leaders' inboxes.
export const meeting = defineCaseType({
  key: 'meeting',
  prefix: 'MØT',
  steps: {
    planned: { stage: 'new', next: ['held', 'closed'] },
    held: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'planned',
  // A closed meeting is never dated after today (AC-7), so it reopens to `held`; reopening a
  // cancelled future meeting to `planned` comes with `reopenStep` as a function (build task 3).
  reopenStep: 'held',
  reasonRequired: [],
  sectionRequired: [],
  inboxLeadersSeeNew: false,
  // Decisions become follow ups (AC-8).
  spawns: ['follow_up'],
  categories: meetingCategories,
  fields: {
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
  },
})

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
