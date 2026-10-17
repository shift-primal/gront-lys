import { z } from 'zod'
import { addDays } from '../../oslo.ts'
import { defineCaseType, type SectionContents } from '../define.ts'
import { caseText } from '../values.ts'

// The value lists of a TEA deviation (spec 0021). Their words live in the UI, keyed by these.

// What is wrong in TSK-registeret (AC-1). Stored only as the case's category.
export const teaErrorTypes = [
  'not_registered',
  'wrong_date',
  'wrong_course',
  'wrong_student',
  'wrong_teacher',
  'wrong_class',
  'duplicate',
  'other',
] as const
// Where the error was found (AC-2).
export const teaFoundWhere = [
  'reporting',
  'tea_check',
  'svv_notice',
  'other',
] as const
// An ordinary report, or a historic one entered afterwards (AC-2, AC-5).
export const teaRegistrationTypes = ['ordinary', 'backfill'] as const
// The likely cause (AC-2), also the investigation's finding (AC-4).
export const teaCauses = [
  'human_error',
  'missing_routine',
  'misread_rules',
  'system_error',
  'transfer',
  'svv_notice',
  'unknown',
] as const
// Whether Statens vegvesen was told, or the faglig leder judged it not reportable (AC-4).
export const teaNotificationDecisions = ['notified', 'not_reportable'] as const
// What the check in TEA showed (AC-4).
export const teaVerificationResults = ['correct', 'still_wrong'] as const

export type TeaErrorType = (typeof teaErrorTypes)[number]
export type TeaFoundWhere = (typeof teaFoundWhere)[number]
export type TeaRegistrationType = (typeof teaRegistrationTypes)[number]
export type TeaCause = (typeof teaCauses)[number]
export type TeaNotificationDecision = (typeof teaNotificationDecisions)[number]
export type TeaVerificationResult = (typeof teaVerificationResults)[number]

// The error type that means the training was never reported, so it has no TSK date (AC-2).
export const teaNotRegistered: TeaErrorType = 'not_registered'

// The four day rule, tof § 7-6 (1), as this spec reads it: calendar days, the training day as
// day 0, no roll over a weekend or public holiday. A cautious reading, not confirmed with
// Statens vegvesen (spec 0021, Legal basis); if they count otherwise, it changes here.
export const teaReportDays = 4

// The school's elevnummer (AC-2): 1 to 9 digits, never a name, and never the 11 digits of a
// fødselsnummer. Spaces around it are dropped.
export const teaStudentReferenceSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{1,9}$/, { message: 'student_reference_invalid' })

// "Meldingen" (AC-2, AC-4): the report form's fields except the error type, which is the case's
// category, and the class, which is the case's class. Its date rules relative to today and the
// training date are core's (`teaReport`).
export const teaReportSchema = z.object({
  studentReference: teaStudentReferenceSchema,
  trainingOn: z.iso.date(),
  teacherMemberId: z.uuid().optional(),
  course: caseText(200).optional(),
  foundOn: z.iso.date(),
  foundWhere: z.enum(teaFoundWhere),
  tskReportedOn: z.iso.date().optional(),
  registrationType: z.enum(teaRegistrationTypes),
  cause: z.enum(teaCauses).optional(),
  text: caseText(4000).optional(),
})

// "Vurdering av meldingen" (AC-4): is it a TEA error at all. "Ikke en TEA-feil" ends with "Avbryt".
export const teaTriageSchema = z.object({
  isTeaError: z.boolean(),
  text: caseText(4000),
})

// "Undersøkelse" (AC-4).
export const teaInvestigationSchema = z.object({
  cause: z.enum(teaCauses),
  text: caseText(10000),
})

// "Retting i TSK" (AC-4): what was done, and when it was registered.
export const teaCorrectionSchema = z.object({
  action: caseText(4000),
  registeredOn: z.iso.date(),
})

const authorityFeedback = caseText(4000).optional()

// "Varsling" (AC-4): told Statens vegvesen on a date, or judged not reportable, with why. The
// judgement is the faglig leder's own, never a legal finding.
export const teaNotificationSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('notified'),
    notifiedOn: z.iso.date(),
    authorityFeedback,
  }),
  z.object({
    decision: z.literal('not_reportable'),
    reason: caseText(2000),
    authorityFeedback,
  }),
])

// "Kontroll i TEA" (AC-4), by the faglig leder only.
export const teaVerificationSchema = z.object({
  checkedOn: z.iso.date(),
  result: z.enum(teaVerificationResults),
  text: caseText(4000).optional(),
})

export type TeaReport = z.output<typeof teaReportSchema>
export type TeaTriage = z.output<typeof teaTriageSchema>
export type TeaInvestigation = z.output<typeof teaInvestigationSchema>
export type TeaCorrection = z.output<typeof teaCorrectionSchema>
export type TeaNotification = z.output<typeof teaNotificationSchema>
export type TeaVerification = z.output<typeof teaVerificationSchema>

// The section keys whose content carries a date that may not be after today or before the
// training date (AC-4), with that date's field.
export const teaDatedSections = {
  correction: 'registeredOn',
  notification: 'notifiedOn',
  verification: 'checkedOn',
} as const

const reportDates = z.object({
  trainingOn: z.iso.date(),
  tskReportedOn: z.iso.date().optional(),
})
const correctionDate = z.object({ registeredOn: z.iso.date() })

// The training date of a saved report, if any.
export function teaTrainingOn(sections: SectionContents): string | undefined {
  const report = reportDates.safeParse(sections.report)
  return report.success ? report.data.trainingOn : undefined
}

// The four day deadline as the case's due date (AC-5): the training date plus four calendar days
// while the training is still unreported, else none. A duplicate was reported, so it never has
// one. Not registered and registered on the wrong student (the right one is still unreported)
// keep it until "Retting i TSK" is saved; every other type is the same, except that a report
// with a TSK date was reported, and only its content is wrong.
export function teaDue(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): string | undefined {
  const { category, sections } = input
  if (category === undefined || category === 'duplicate') return undefined
  const report = reportDates.safeParse(sections.report)
  if (!report.success) return undefined
  if (correctionDate.safeParse(sections.correction).success) return undefined
  const stillUnreported =
    category === 'not_registered' ||
    category === 'wrong_student' ||
    report.data.tskReportedOn === undefined
  return stillUnreported
    ? addDays(report.data.trainingOn, teaReportDays)
    : undefined
}

// TEA-avvik (spec 0021): training registered wrong in TSK-registeret, worked one step at a time.
export const teaDeviation = defineCaseType({
  key: 'tea_deviation',
  prefix: 'TEA',
  steps: {
    reported: { stage: 'new', next: ['investigating'] },
    investigating: { stage: 'in_progress', next: ['correcting'] },
    correcting: { stage: 'in_progress', next: ['notifying'] },
    notifying: { stage: 'in_progress', next: ['verifying'] },
    // "Send tilbake" to correcting, with a reason (AC-1).
    verifying: { stage: 'in_progress', next: ['closed', 'correcting'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'reported',
  // AC-1, AC-7, from the case state alone: back to `reported` for a case cancelled at triage, to
  // `investigating` while nothing was ever investigated, else to `correcting`. A case leaves
  // `reported` only with a triage saying it is a TEA error, and triage is written only at
  // `reported`, so a case with no investigation and no such triage was cancelled at `reported`.
  reopenStep: (state) => {
    const saved = (key: string) => state.sections.find((s) => s.key === key)
    if (saved('investigation')) return 'correcting'
    return saved('triage')?.content.isTeaError === true
      ? 'investigating'
      : 'reported'
  },
  reasonRequired: [{ from: 'verifying', to: 'correcting' }],
  sectionRequired: [],
  // Only the faglig leder verifies, closes or sends back (AC-7).
  stepMovers: { verifying: ['faglig_leder'] },
  categories: teaErrorTypes,
  fields: {
    title: 'derived',
    severity: 'optional',
    class: 'required',
    due: 'derived',
    category: 'required',
  },
  derivedDue: teaDue,
  // Each section is written at its own step, so the record reads in order (AC-4).
  sectionSteps: {
    report: ['reported', 'investigating'],
    triage: ['reported'],
    investigation: ['investigating'],
    correction: ['correcting'],
    notification: ['notifying', 'verifying'],
    verification: ['verifying'],
  },
  personRoles: ['reporter', 'affected'],
  defaultOwner: 'faglig_leder',
  // "Opprett tiltak" and "Ta opp i møte" from a TEA deviation (AC-12).
  spawns: ['follow_up', 'meeting'],
  creators: ['faglig_leder', 'deputy_lead', 'teacher', 'office'],
  defaultAudience: 'standard',
  // The reporter and the affected teacher read neither the notes nor who else is on it.
  notesReaders: ['leader', 'owner'],
  // The reporter sees the status and dates, never why a leader moved or cancelled (AC-13).
  reasonReaders: 'notes',
  peopleReaders: ['leader', 'owner'],
  sections: {
    // Written at create on the reporter's behalf, then only by leaders and the owner (AC-3).
    report: {
      kind: 'document',
      schema: teaReportSchema,
      readers: ['leader', 'owner', 'reporter'],
      writers: ['leader', 'owner'],
    },
    triage: {
      kind: 'document',
      schema: teaTriageSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    investigation: {
      kind: 'document',
      schema: teaInvestigationSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    correction: {
      kind: 'document',
      schema: teaCorrectionSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    notification: {
      kind: 'document',
      schema: teaNotificationSchema,
      readers: ['leader', 'owner'],
      writers: ['leader', 'owner'],
    },
    // Only the faglig leder checks in TEA (AC-4, AC-8); every writer is a reader.
    verification: {
      kind: 'document',
      schema: teaVerificationSchema,
      readers: ['leader', 'owner', 'faglig_leder'],
      writers: ['faglig_leder'],
    },
  },
})
