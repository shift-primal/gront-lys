import { z } from 'zod'
import { addDays } from '../../oslo.ts'
import type { CaseError } from '../case.ts'
import { defineCaseType, type SectionContents } from '../define.ts'
import { caseText, type DueEnd } from '../values.ts'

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
// Whether the training was reported, or the correction registered, within the four days (AC-6),
// computed on the server and stored, never sent by a client.
export const teaTimings = ['on_time', 'late', 'unknown'] as const

export type TeaErrorType = (typeof teaErrorTypes)[number]
export type TeaFoundWhere = (typeof teaFoundWhere)[number]
export type TeaRegistrationType = (typeof teaRegistrationTypes)[number]
export type TeaCause = (typeof teaCauses)[number]
export type TeaNotificationDecision = (typeof teaNotificationDecisions)[number]
export type TeaVerificationResult = (typeof teaVerificationResults)[number]
export type TeaTiming = (typeof teaTimings)[number]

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

// "Retting i TSK" (AC-4): what was done, when it was registered and by whom (spec 0035, AC-3),
// and whether the school's own student register was put right too (tof § 5-5).
export const teaCorrectionSchema = z.object({
  action: caseText(4000),
  registeredOn: z.iso.date(),
  registeredByMemberId: z.uuid().optional(),
  studentRecordUpdated: z.boolean().optional(),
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

// "Sluttrapport" (AC-9): one entry by the faglig leder, which they may share with the reporter.
export const teaFinalReportSchema = z.object({ text: caseText(4000) })

// The `report` and `correction` sections as stored (AC-6): the input schema plus the timing core
// computes in `teaDeriveSection`. A save's input is parsed with the input schema, which drops a
// timing a client sends, and the hook adds it back from the dates.
export const teaReportStoredSchema = teaReportSchema.extend({
  reportTiming: z.enum(teaTimings),
})
export const teaCorrectionStoredSchema = teaCorrectionSchema.extend({
  correctionTiming: z.enum(teaTimings),
})

// What a report form sends, before core adds its timing.
export type TeaReportInput = z.output<typeof teaReportSchema>
export type TeaReport = z.output<typeof teaReportStoredSchema>
export type TeaTriage = z.output<typeof teaTriageSchema>
export type TeaInvestigation = z.output<typeof teaInvestigationSchema>
export type TeaCorrection = z.output<typeof teaCorrectionStoredSchema>
export type TeaNotification = z.output<typeof teaNotificationSchema>
export type TeaVerification = z.output<typeof teaVerificationSchema>
export type TeaFinalReport = z.output<typeof teaFinalReportSchema>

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

// The four day deadline of tof § 7-6 (1) for this case, or none (AC-5): the training date plus
// four calendar days while the training waits to be reported for the right student
// (`teaStillUnreported`). A duplicate was reported, so it never has one, and neither has a report
// with a TSK date whose content alone is wrong: the regulation sets no deadline for that fix. The
// deadline stays once the fix is registered (issue 237), so the case and its printout can say
// whether it was met.
export function teaDeadline(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): string | undefined {
  const { category, sections } = input
  if (category === undefined || category === 'duplicate') return undefined
  const report = reportDates.safeParse(sections.report)
  if (!report.success) return undefined
  return teaStillUnreported(category, report.data.tskReportedOn)
    ? addDays(report.data.trainingOn, teaReportDays)
    : undefined
}

// The case's due date (AC-5): the deadline while there is still something to do by it, so none
// once "Retting i TSK" is saved. The deadline itself stays readable from `teaDeadline`.
export function teaDue(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): string | undefined {
  if (correctionDate.safeParse(input.sections.correction).success) {
    return undefined
  }
  return teaDeadline(input)
}

// Why a derived due date ended (issue 237), for the history line in place of "Fristen ble
// fjernet": the fix was registered in TSK, or the case turned out to have no deadline because the
// training was reported (a TSK date, or a duplicate).
export function teaDueEnd(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): DueEnd {
  return correctionDate.safeParse(input.sections.correction).success &&
    teaDeadline(input) !== undefined
    ? 'corrected'
    : 'reported'
}

// The deadline as the case page and the printout show it (issue 237): `none` where the regulation
// sets none, `open` until the fix is registered, then `met` or `missed` from the day it was
// registered, compared fresh with the deadline so a later edit of the training date counts.
// Undefined without a readable report, so a viewer who does not read it sees the due date only.
export type TeaDeadlineView =
  | { readonly kind: 'none' }
  | { readonly kind: 'open'; readonly on: string }
  | {
      readonly kind: 'met' | 'missed'
      readonly on: string
      readonly registeredOn: string
    }

export function teaDeadlineView(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): TeaDeadlineView | undefined {
  if (!reportDates.safeParse(input.sections.report).success) return undefined
  const on = teaDeadline(input)
  if (on === undefined) return { kind: 'none' }
  const correction = correctionDate.safeParse(input.sections.correction)
  if (!correction.success) return { kind: 'open', on }
  const { registeredOn } = correction.data
  return { kind: registeredOn <= on ? 'met' : 'missed', on, registeredOn }
}

// Whether the training still waits to be reported for the right student, so the four days of
// tof § 7-6 (1) are the regulation's own deadline for the correction: not registered, registered
// on the wrong student, or no TSK date. Otherwise it was reported and only its content is wrong,
// and measuring the correction against the four days is Grønt Lys's own choice.
export function teaStillUnreported(
  category: string | undefined,
  tskReportedOn: string | undefined,
): boolean {
  return (
    category === 'not_registered' ||
    category === 'wrong_student' ||
    tskReportedOn === undefined
  )
}

// On time when `day` is on or before the training date plus the four days, late after, unknown
// without a day or a training date (AC-6). Dates compare as ISO strings, so no clock is read.
export function teaTiming(
  day: string | undefined,
  trainingOn: string | undefined,
): TeaTiming {
  if (day === undefined || trainingOn === undefined) return 'unknown'
  return day <= addDays(trainingOn, teaReportDays) ? 'on_time' : 'late'
}

function dayOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

// The late flags (AC-6), the type's `deriveSection`: `report` gets `reportTiming` from its own TSK
// date, `correction` gets `correctionTiming` from its registration date, both measured from the
// report's training date plus four days. Whatever a client sent for them was already dropped by
// the input schema. Every other section is stored as it came.
export function teaDeriveSection(
  key: string,
  content: Record<string, unknown>,
  ctx: { readonly sections: SectionContents },
): Record<string, unknown> {
  if (key === 'report') {
    return {
      ...content,
      reportTiming: teaTiming(
        dayOf(content.tskReportedOn),
        dayOf(content.trainingOn),
      ),
    }
  }
  if (key === 'correction') {
    return {
      ...content,
      correctionTiming: teaTiming(
        dayOf(content.registeredOn),
        teaTrainingOn(ctx.sections),
      ),
    }
  }
  return content
}

const triageResult = z.object({ isTeaError: z.boolean() })
const verificationResult = z.object({ result: z.enum(teaVerificationResults) })

// The type's own move rules (AC-7), after the saved sections are checked: a triage that found no
// TEA error ends with a cancel, never with the correction (`triage_not_tea`), and a check in TEA
// that found it still wrong goes back to correcting, never closed (`verification_failed`). The
// check in TEA is optional (spec 0035, AC-6): closing without one passes.
export function teaStepCheck(
  state: {
    readonly sections: readonly {
      readonly key: string
      readonly content: unknown
    }[]
  },
  to: string,
): CaseError | undefined {
  const saved = (key: string) => state.sections.find((s) => s.key === key)
  if (to === 'correcting') {
    const triage = triageResult.safeParse(saved('triage')?.content)
    return triage.success && !triage.data.isTeaError
      ? 'triage_not_tea'
      : undefined
  }
  if (to === 'closed') {
    const check = verificationResult.safeParse(saved('verification')?.content)
    return check.success && check.data.result !== 'correct'
      ? 'verification_failed'
      : undefined
  }
  return undefined
}

// A category change to "Ikke meldt inn" while the report holds a TSK date (AC-6): training that
// was reported cannot be unreported.
export function teaCategoryCheck(input: {
  readonly category: string | undefined
  readonly sections: SectionContents
}): CaseError | undefined {
  const report = reportDates.safeParse(input.sections.report)
  return input.category === teaNotRegistered &&
    report.success &&
    report.data.tskReportedOn !== undefined
    ? 'tsk_date_not_allowed'
    : undefined
}

// Where a reopen lands (AC-1, AC-7): always `reported`, so "Start retting" names who fixes it
// again (spec 0035, AC-2), since the corrector left with the step the case was closed or
// cancelled from. A case cancelled at `reported` went back there before too.
export function teaReopenStep(): 'reported' {
  return 'reported'
}

// The steps a new case passes (spec 0035, AC-1); `investigating` and `notifying` stay only for
// cases already at them, and the step bar shows them only then.
export const teaShortPath = [
  'reported',
  'correcting',
  'verifying',
  'closed',
] as const

// The optional parts the faglig leder adds under "Legg til" (AC-6), in the page's order.
export const teaOptionalParts = [
  'investigation',
  'notification',
  'verification',
] as const

// The one who fixes it in TSK (spec 0035, AC-2): a place held only while the case is at
// `correcting`, set by `startTeaCorrection` and removed when the case leaves the step.
export const teaCorrection = {
  step: 'correcting',
  role: 'corrector',
  // Where "Start retting" may start from; from `verifying` it is "Send tilbake", with a reason.
  from: ['reported', 'investigating', 'verifying'],
} as const

// TEA-avvik (spec 0021): training registered wrong in TSK-registeret. The short path (spec 0035,
// AC-1) is reported, correcting, verifying ("Til faglig leder"), closed; `investigating` and
// `notifying` stay only for cases already at them, and nothing moves into them.
export const teaDeviation = defineCaseType({
  key: 'tea_deviation',
  prefix: 'TEA',
  steps: {
    reported: { stage: 'new', next: ['correcting'] },
    investigating: { stage: 'in_progress', next: ['correcting'] },
    correcting: { stage: 'in_progress', next: ['verifying'] },
    notifying: { stage: 'in_progress', next: ['verifying'] },
    // "Send tilbake" to correcting, with a reason (AC-1).
    verifying: { stage: 'in_progress', next: ['closed', 'correcting'] },
    closed: { stage: 'closed', next: [] },
    cancelled: { stage: 'cancelled', next: [] },
  },
  initialStep: 'reported',
  reopenStep: teaReopenStep,
  reasonRequired: [{ from: 'verifying', to: 'correcting' }],
  // A move out of a step needs that step's own section (AC-7), saved since the case last entered
  // it; starting the correction needs nothing, and closing needs no check in TEA (spec 0035).
  sectionRequired: [
    { from: 'investigating', to: 'correcting', section: 'investigation' },
    { from: 'correcting', to: 'verifying', section: 'correction' },
    { from: 'notifying', to: 'verifying', section: 'notification' },
  ],
  sectionRequiredSinceEntry: true,
  stepCheck: teaStepCheck,
  categoryCheck: teaCategoryCheck,
  // Only the faglig leder closes or sends back (AC-7). At `correcting` the corrector sends it on
  // too, which also brings it to their inbox (spec 0035, AC-3, AC-5).
  stepMovers: {
    correcting: ['leader', 'owner', 'corrector'],
    verifying: ['faglig_leder'],
  },
  categories: teaErrorTypes,
  fields: {
    title: 'derived',
    severity: 'optional',
    class: 'required',
    due: 'derived',
    category: 'required',
  },
  derivedDue: teaDue,
  derivedDueEnd: teaDueEnd,
  deriveSection: teaDeriveSection,
  // Each section is written at its own step, so the record reads in order (AC-4); the cause and
  // the varsling are parts the leader adds along the way (spec 0035, AC-6).
  sectionSteps: {
    // Still fixable while the TSK fix is under way, since that is when a wrong date shows.
    report: ['reported', 'investigating', 'correcting'],
    triage: ['reported'],
    investigation: ['reported', 'investigating', 'correcting', 'verifying'],
    correction: ['correcting'],
    notification: ['correcting', 'notifying', 'verifying'],
    verification: ['verifying'],
    // Also on the closed case (AC-9), never on a cancelled one.
    final_report: ['verifying', 'closed'],
  },
  personRoles: ['reporter', 'affected', 'corrector'],
  defaultOwner: 'faglig_leder',
  // "Opprett tiltak" and "Ta opp i møte" from a TEA deviation (AC-12).
  spawns: ['follow_up', 'meeting'],
  creators: ['faglig_leder', 'deputy_lead', 'teacher', 'office'],
  // Someone else's report emails the faglig leder (spec 0037, AC-1).
  notifiesLeader: true,
  defaultAudience: 'standard',
  // The reporter and the affected teacher read neither the notes nor who else is on it.
  notesReaders: ['leader', 'owner'],
  // The reporter sees the status and dates, never why a leader moved or cancelled (AC-13).
  reasonReaders: 'notes',
  peopleReaders: ['leader', 'owner'],
  sections: {
    // Written at create on the reporter's behalf, then only by leaders and the owner (AC-3). The
    // corrector reads it while fixing, since TSK needs the elevnummer (spec 0035, AC-4).
    report: {
      kind: 'document',
      schema: teaReportSchema,
      readers: ['leader', 'owner', 'reporter', 'corrector'],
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
      readers: ['leader', 'owner', 'corrector'],
      writers: ['leader', 'owner', 'corrector'],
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
    // "Sluttrapport" (AC-9), the spec's `finalReport` (snake_case as the registry wants): by the
    // faglig leder only, also once closed, each entry shared with the reporter or not.
    final_report: {
      kind: 'entries',
      schema: teaFinalReportSchema,
      readers: ['leader', 'owner', 'faglig_leder'],
      writers: ['faglig_leder'],
      writableWhenFrozen: true,
      shareTo: 'reporter',
    },
  },
})
