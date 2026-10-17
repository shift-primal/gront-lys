import { z } from 'zod'
import { defineCaseType } from '../define.ts'
import { caseText } from '../values.ts'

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

export type DeviationCategory = (typeof deviationCategories)[number]
export type DeviationFoundBy = (typeof deviationFoundBy)[number]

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
  reasonRequired: [],
  categories: deviationCategories,
  fields: {
    severity: 'optional',
    class: 'optional',
    due: 'optional',
    category: 'required',
  },
  personRoles: ['reporter', 'affected'],
  defaultOwner: 'faglig_leder',
  creators: ['faglig_leder', 'deputy_lead', 'teacher', 'office'],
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
  },
})
