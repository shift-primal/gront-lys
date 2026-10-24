import { z } from 'zod'
import { defineCaseType } from '../define.ts'
import { caseText, type Severity, severities } from '../values.ts'

// The value lists of a deviation (spec 0018). Their words live in the UI, keyed by these.
export const deviationCategories = [
  'vehicle_incident',
  'equipment',
  'student_incident',
  'broken_routine',
  'near_miss',
  'other',
] as const
// How the deviation was found (AC-3).
export const deviationFoundBy = [
  'own_observation',
  'teacher_report',
  'student_feedback',
  'hospitering',
  'office_report',
  'routine_control',
  'other',
] as const

// Who a party is, and who gave a statement (AC-7, AC-8).
export const deviationPartyRoles = [
  'affected_teacher',
  'other_teacher',
  'student',
  'office',
  'other',
] as const
// The party roles that name a member of the school; the others take a label (AC-8).
export const deviationMemberPartyRoles = [
  'affected_teacher',
  'other_teacher',
  'office',
] as const
export const deviationLabelPartyRoles = ['student', 'other'] as const
// What the leader found (AC-9).
export const deviationFindings = [
  'deviation',
  'guidance_need',
  'complaint',
  'misunderstanding',
  'other',
] as const
// How the case ended (AC-10).
export const deviationOutcomes = [
  'confirmed',
  'partly_confirmed',
  'not_confirmed',
  'reclassified',
] as const

export const maxDeviationParties = 20

export type DeviationCategory = (typeof deviationCategories)[number]
export type DeviationFoundBy = (typeof deviationFoundBy)[number]
export type DeviationPartyRole = (typeof deviationPartyRoles)[number]
export type DeviationFinding = (typeof deviationFindings)[number]
export type DeviationOutcome = (typeof deviationOutcomes)[number]

// The only category that asks for a vehicle on the report form (AC-3).
export const vehicleCategory: DeviationCategory = 'vehicle_incident'

export const deviationVehicleSchema = caseText(40)

// "Hva det gjelder" (AC-4). Every field but the text is optional, so content saved before
// spec 0018 stays valid.
export const deviationDescriptionSchema = z.object({
  text: caseText(10000),
  occurredOn: z.iso.date().optional(),
  foundBy: z.enum(deviationFoundBy).optional(),
  vehicle: deviationVehicleSchema.optional(),
  suggestedAffectedMemberId: z.uuid().optional(),
})

export type DeviationDescription = z.output<typeof deviationDescriptionSchema>

// "Uttalelser" (AC-7): one entry per statement, never edited.
export const deviationStatementSchema = z.object({
  text: caseText(4000),
  givenBy: z.enum(deviationPartyRoles),
})

// One party (AC-8): a member for a teacher or the office, a label (a student id) otherwise.
// Strict, so a label on a member party or a member on a label party is `invalid_content`.
export const deviationPartySchema = z.discriminatedUnion('role', [
  z.strictObject({
    role: z.enum(deviationMemberPartyRoles),
    memberId: z.uuid(),
  }),
  z.strictObject({
    role: z.enum(deviationLabelPartyRoles),
    label: caseText(80),
  }),
])

// "Parter" (AC-8). Naming someone here never puts them on the case.
export const deviationPartiesSchema = z.object({
  parties: z.array(deviationPartySchema).max(maxDeviationParties),
})

// "Vurdering" (AC-9). The risk is the case's severity, not a second scale.
export const deviationAssessmentSchema = z.object({
  text: caseText(10000),
  finding: z.enum(deviationFindings),
  immediateAction: z.boolean(),
})

// "Konklusjon" (AC-10).
export const deviationConclusionSchema = z.object({
  text: caseText(10000),
  outcome: z.enum(deviationOutcomes),
})

export type DeviationParty = z.output<typeof deviationPartySchema>
export type DeviationParties = z.output<typeof deviationPartiesSchema>
export type DeviationAssessment = z.output<typeof deviationAssessmentSchema>
export type DeviationConclusion = z.output<typeof deviationConclusionSchema>

export const deviation = defineCaseType({
  key: 'deviation',
  prefix: 'AVV',
  steps: {
    reported: { stage: 'new', next: ['handling', 'closed'] },
    handling: { stage: 'in_progress', next: ['closed'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'reported',
  reopenStep: 'handling',
  // A close straight from "Meldt" says why; a close after handling needs the conclusion
  // (spec 0018, AC-11).
  reasonRequired: [{ from: 'reported', to: 'closed' }],
  sectionRequired: [{ from: 'handling', to: 'closed', section: 'conclusion' }],
  categories: deviationCategories,
  fields: {
    title: 'required',
    severity: 'optional',
    class: 'optional',
    due: 'optional',
    category: 'required',
  },
  personRoles: ['reporter', 'affected'],
  defaultOwner: 'faglig_leder',
  // "Opprett tiltak" (spec 0019, AC-10) and "Ta opp i møte" (spec 0020, AC-13): a follow up or a
  // meeting made from a deviation stays linked to it.
  spawns: ['follow_up', 'meeting'],
  creators: ['faglig_leder', 'deputy_lead', 'teacher', 'office'],
  // Someone else's report emails the faglig leder (spec 0037, AC-1).
  notifiesLeader: true,
  defaultAudience: 'standard',
  // The affected teacher reads neither the notes nor who else is on the case (who reported).
  notesReaders: ['leader', 'owner'],
  peopleReaders: ['leader', 'owner'],
  sections: {
    description: {
      kind: 'document',
      schema: deviationDescriptionSchema,
      readers: ['leader', 'owner', 'reporter'],
      writers: ['owner', 'reporter'],
    },
    facts: {
      kind: 'entries',
      schema: z.object({ text: caseText(4000) }),
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
      shareTo: 'affected',
    },
    statements: {
      kind: 'entries',
      schema: deviationStatementSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
      shareTo: 'affected',
    },
    parties: {
      kind: 'document',
      schema: deviationPartiesSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    assessment: {
      kind: 'document',
      schema: deviationAssessmentSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    conclusion: {
      kind: 'document',
      schema: deviationConclusionSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
  },
})

// AC-9: an assessment that asks for immediate action on a case with no severity, or one before
// `high`, suggests raising it. A hint only; it never blocks a save.
export function suggestsHigherSeverity(
  assessment: Pick<DeviationAssessment, 'immediateAction'> | undefined,
  severity: Severity | undefined,
): boolean {
  if (!assessment?.immediateAction) return false
  return (
    severity === undefined ||
    severities.indexOf(severity) < severities.indexOf('high')
  )
}
