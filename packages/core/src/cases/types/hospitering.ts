import { z } from 'zod'
import { osloDay } from '../../oslo.ts'
import type { CaseError, CaseState } from '../case.ts'
import { defineCaseType, type StepCheckInput } from '../define.ts'
import { meetingInFuture } from '../meeting.ts'
import { caseText } from '../values.ts'
import { meetingTimeSchema } from './meeting.ts'

// The value lists of a hospitering (spec 0026, AC-1, AC-2). Their words live in the UI, keyed by
// these. The variant is the case's category: only the faglig leder's own (`leader`) can count
// for the annual plan; a colleague observing a colleague (`collegial`) never does (tof § 6-6
// (1) c, Statens vegvesen 2009: the faglig leder guides and controls in person).
export const hospiteringCategories = ['leader', 'collegial'] as const

export type HospiteringCategory = (typeof hospiteringCategories)[number]

// "Arena" (AC-2).
export const hospiteringArenas = [
  'driving',
  'theory',
  'course',
  'other',
] as const

// "Hvordan kom den i stand" (AC-2): a spot check needs a reason.
export const hospiteringOrigins = [
  'planned',
  'spot_check',
  'teacher_asked',
] as const

export type HospiteringArena = (typeof hospiteringArenas)[number]
export type HospiteringOrigin = (typeof hospiteringOrigins)[number]

// "Hvem ser den?" (AC-2): the two audiences a hospitering may have. Never `team`, so no
// observation is read by the whole staff (GDPR art. 5 (1) c).
export const hospiteringAudiences = ['standard', 'restricted'] as const

// The audience "Hvem ser den?" starts at (AC-2): the leaders read the faglig leder's own, while a
// colleague's stays with the two of them and the faglig leder unless the creator chooses it.
export function hospiteringDefaultAudience(
  category: HospiteringCategory,
): (typeof hospiteringAudiences)[number] {
  return category === 'leader' ? 'standard' : 'restricted'
}

// The roles the observed teacher may hold (AC-2): they teach.
export const hospiteringObservedRoles = ['teacher', 'deputy_lead'] as const

// The roles a colleague observing may hold (AC-2): anyone who teaches, the faglig leder too.
export const hospiteringCollegialObserverRoles = [
  'teacher',
  'deputy_lead',
  'faglig_leder',
] as const

// The `plan` section (AC-3): the time, where it happens, what it is for and how it came about.
// The date is the case's due date, so it lives on the spine, not here. A spot check carries its
// reason, and only a spot check does.
export const hospiteringPlanSchema = z
  .object({
    startsAt: meetingTimeSchema.optional(),
    arena: z.enum(hospiteringArenas),
    arenaDetail: caseText(200).optional(),
    place: caseText(200).optional(),
    purpose: caseText(2000),
    origin: z.enum(hospiteringOrigins),
    spotCheckReason: caseText(1000).optional(),
  })
  .refine(
    (plan) =>
      (plan.origin === 'spot_check') === (plan.spotCheckReason !== undefined),
    { message: 'a spot check and only a spot check has a reason' },
  )

export const hospiteringTextSchema = z.object({ text: caseText(10000) })

// "Faktiske rettelser" (AC-3): one correction per entry, never changing the observation.
export const hospiteringFactCorrectionSchema = z.object({
  text: caseText(2000),
})

// "Felles avslutning" (AC-3): one document either of the two saves.
export const hospiteringJointClosingSchema = z.object({
  text: caseText(4000),
  nextSteps: caseText(2000).optional(),
})

export const hospiteringLeaderCommentSchema = z.object({ text: caseText(4000) })

export type HospiteringPlan = z.output<typeof hospiteringPlanSchema>
export type HospiteringText = z.output<typeof hospiteringTextSchema>
export type HospiteringJointClosing = z.output<
  typeof hospiteringJointClosingSchema
>
export type HospiteringLeaderComment = z.output<
  typeof hospiteringLeaderCommentSchema
>

// The steps a hospitering has happened at (AC-5): never before its date.
const observedSteps: readonly string[] = ['observed', 'closed']

// The type's `stepCheck` (AC-5): not observed or closed before its date in Europe/Oslo.
export function hospiteringStepCheck(
  state: CaseState,
  to: string,
  input: StepCheckInput,
): CaseError | undefined {
  return observedSteps.includes(to) &&
    meetingInFuture(state.case, osloDay(input.now))
    ? 'hospitering_in_future'
    : undefined
}

// The type's `reopenStep` (AC-1): `planned` while its date is after today, else `observed`, so a
// cancelled future hospitering never lands in `observed` early.
export function hospiteringReopenStep(
  state: CaseState,
  today: string,
): 'planned' | 'observed' {
  return meetingInFuture(state.case, today) ? 'planned' : 'observed'
}

// A hospitering (spec 0026): one person sits in on a teacher's lesson. The observer writes what
// they saw, the observed teacher a reflection and fact corrections (which never change the
// observation), the two a joint closing, and a leader may comment. Each writes only their own
// part, and only once it has happened; the leader's comment may still come after closing. Every
// section is read by everyone on the case, so the observed teacher reads all that is written
// about them (GDPR art. 15). The observer and the observed are set only by the type's own flows,
// and the observed teacher never leads their own hospitering.
export const hospitering = defineCaseType({
  key: 'hospitering',
  prefix: 'HOS',
  dateKind: 'date',
  steps: {
    planned: { stage: 'new', next: ['observed'] },
    observed: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'planned',
  reopenStep: hospiteringReopenStep,
  reasonRequired: [],
  // Closing needs the joint closing, or a reason why there is none (AC-5).
  sectionRequired: [
    {
      from: 'observed',
      to: 'closed',
      section: 'joint_closing',
      orReason: true,
    },
  ],
  // A joint closing saved before a reopen does not carry the next close (AC-3).
  sectionRequiredSinceEntry: true,
  stepCheck: hospiteringStepCheck,
  inboxLeadersSeeNew: false,
  categories: hospiteringCategories,
  fields: {
    // Prefilled "<Hva slags> <dato>", never a name (spec 0018's title hint).
    title: 'required',
    severity: 'absent',
    class: 'optional',
    // "Dato": may be in the past, for one recorded afterwards, so `refusePastDue` is not set.
    due: 'required',
    category: 'required',
  },
  personRoles: ['reporter', 'observer', 'observed'],
  flowRoles: ['observer', 'observed'],
  observedNotLeader: 'observed',
  defaultOwner: 'creator',
  creators: ['faglig_leder', 'deputy_lead', 'teacher'],
  // A teacher observes a colleague or is observed by one, never the leader's control (AC-2).
  creatorCategories: { teacher: ['collegial'] },
  defaultAudience: 'standard',
  allowedAudiences: hospiteringAudiences,
  // "Opprett tiltak" and "Ta opp i møte" for a leader of the case (AC-9), prefilled with the
  // observed teacher.
  spawns: ['follow_up', 'meeting'],
  notesReaders: ['leader'],
  peopleReaders: ['everyone'],
  sectionSteps: {
    plan: ['planned', 'observed'],
    observation: ['observed'],
    reflection: ['observed'],
    fact_corrections: ['observed'],
    joint_closing: ['observed'],
    leader_comment: ['observed', 'closed'],
  },
  sections: {
    plan: {
      kind: 'document',
      schema: hospiteringPlanSchema,
      readers: ['everyone'],
      writers: ['leader', 'owner'],
    },
    observation: {
      kind: 'document',
      schema: hospiteringTextSchema,
      readers: ['everyone'],
      writers: ['observer'],
    },
    reflection: {
      kind: 'document',
      schema: hospiteringTextSchema,
      readers: ['everyone'],
      writers: ['observed'],
    },
    fact_corrections: {
      kind: 'entries',
      schema: hospiteringFactCorrectionSchema,
      readers: ['everyone'],
      writers: ['observed'],
    },
    joint_closing: {
      kind: 'document',
      schema: hospiteringJointClosingSchema,
      readers: ['everyone'],
      writers: ['observer', 'observed'],
    },
    leader_comment: {
      kind: 'document',
      schema: hospiteringLeaderCommentSchema,
      readers: ['everyone'],
      writers: ['leader'],
      writableWhenFrozen: true,
    },
  },
})
