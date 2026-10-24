import { z } from 'zod'
import {
  type DeviationParties,
  deviationCategories,
  deviationFindings,
  deviationFoundBy,
  deviationLabelPartyRoles,
  deviationMemberPartyRoles,
  deviationOutcomes,
  deviationPartyRoles,
  maxDeviationParties,
} from './types/deviation.ts'
import { maxFollowUpAffected, maxFollowUpSubtasks } from './types/follow-up.ts'
import {
  hospiteringArenas,
  hospiteringAudiences,
  hospiteringCategories,
  hospiteringOrigins,
} from './types/hospitering.ts'
import {
  maxMeetingAgendaItems,
  maxMeetingParticipants,
  meetingCategories,
  meetingDuration,
  meetingTimePattern,
} from './types/meeting.ts'
import {
  teaCauses,
  teaErrorTypes,
  teaFoundWhere,
  teaNotificationDecisions,
  teaNotRegistered,
  teaRegistrationTypes,
  teaStudentReferenceSchema,
  teaVerificationResults,
} from './types/tea-deviation.ts'
import {
  caseReasonSchema,
  caseText,
  caseTitleSchema,
  type Severity,
  severitySchema,
} from './values.ts'

// One schema per form (spec 0007), used by TanStack Form in the browser and by the server
// function's validator, so a field's message shows before any request is sent. The words of
// each message live in the UI, keyed by the field and the issue code.

// An empty choice ('' from a select or a date input) is no value.
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (v === '' ? undefined : v), schema.optional())
}

// Free text that may be left blank: blank or only spaces means none.
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .refine((s) => !s.includes('\u0000'), { message: 'no NUL characters' })
    .transform((s) => s || undefined)
    .optional()
}

// A choice that must be made: an empty or missing select is `required`, like an empty text
// field, and anything off the list is invalid.
function requiredChoice<const T extends readonly [string, ...string[]]>(
  values: T,
) {
  return z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(values, {
      error: (issue) => (issue.input === undefined ? 'required' : undefined),
    }),
  )
}

const classCodeSchema = z.string().min(1).max(20)
const categoryKeySchema = z.string().min(1).max(40)

// "Når skjedde det?" refusing a date after today, Europe/Oslo, as the server's clock gives it
// (spec 0018, AC-3). The server checks again in core; this only shows the message before a
// request is sent. A field check, not an object refinement, so it shows with the other fields'
// errors instead of only once they all pass.
function occurredOnUntil(today: string) {
  return optional(
    z.iso.date().refine((day) => day <= today, { message: 'date_in_future' }),
  )
}

// What the reporter tells about a deviation beyond its title (spec 0018, AC-3, AC-4), shared by
// the report form and the description's edit form.
const deviationDetails = {
  occurredOn: optional(z.iso.date()),
  foundBy: optional(z.enum(deviationFoundBy)),
  vehicle: optionalText(40),
  suggestedAffectedMemberId: optional(z.uuid()),
}

export const reportDeviationForm = z.object({
  // Made by the browser when the form mounts, so a double submit finds the first case (AC-2).
  id: z.uuid(),
  category: requiredChoice(deviationCategories),
  title: caseTitleSchema,
  text: caseText(10000),
  severity: optional(severitySchema),
  classCode: optional(classCodeSchema),
  ...deviationDetails,
})

// The browser's report form: also refuses a date after `today` (from `reportOptions`).
export function reportDeviationFormFor(today: string) {
  return reportDeviationForm.extend({ occurredOn: occurredOnUntil(today) })
}

// "Nytt tiltak" (spec 0019, AC-2): a title, the owner (always sent, the creator by default) and
// the deadline. The id is made when the form mounts, so a double submit finds the first case.
const requiredDay = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.iso.date({
    error: (issue) => (issue.input === undefined ? 'required' : undefined),
  }),
)

export const newFollowUpForm = z.object({
  id: z.uuid(),
  title: caseTitleSchema,
  ownerMemberId: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.uuid({
      error: (issue) => (issue.input === undefined ? 'required' : undefined),
    }),
  ),
  dueOn: requiredDay,
  // "Flere detaljer" (AC-2), all optional.
  text: optionalText(10000),
  foundOn: optional(z.iso.date()),
  category: optional(categoryKeySchema),
  severity: optional(severitySchema),
  classCode: optional(classCodeSchema),
  affectedMemberIds: z.array(z.uuid()).max(maxFollowUpAffected).default([]),
})

// A found date is part of the description, so it needs the text (`invalid_content` in core).
function foundNeedsText(
  value: { readonly text?: string; readonly foundOn?: string },
  ctx: z.RefinementCtx,
) {
  if (value.foundOn !== undefined && value.text === undefined) {
    ctx.addIssue({ code: 'custom', path: ['text'], message: 'required' })
  }
}

// The browser's form: also refuses a deadline before `today` and a found date after it (both
// from `followUpOptions`). The server checks again in core (`due_in_past`, `date_in_future`).
export function newFollowUpFormFor(today: string) {
  return newFollowUpForm
    .extend({
      dueOn: requiredDay.refine(
        (day) => typeof day === 'string' && day >= today,
        { message: 'due_in_past' },
      ),
      foundOn: occurredOnUntil(today),
    })
    .superRefine(foundNeedsText)
}

export type NewFollowUpForm = z.input<typeof newFollowUpForm>

// "Nytt møte" (spec 0020, AC-3): what kind of meeting, who takes part, the date (which may be in
// the past, for a meeting recorded afterwards), the time and length, where and what for, a class,
// and a title the page prefills from the kind and the date. The id is made when the form mounts,
// so a double submit finds the first meeting. The organiser is never a participant; core leaves
// them out and refuses a meeting with nobody else (`participant_required`).
// "Dagsorden" as a form holds it (spec 0020, AC-4): each row's id is made by the form when the
// row is added (or the template fills it in), and "Hvem tar det opp" is optional.
const agendaItems = z
  .array(
    z.object({
      id: z.uuid(),
      text: caseText(500),
      ownerMemberId: optional(z.uuid()),
    }),
  )
  .max(maxMeetingAgendaItems)

export const agendaForm = z.object({ items: agendaItems })

// One decision (spec 0020, AC-4): its id made by the form, so a repeated submit adds one.
export const decisionEntryForm = z.object({
  id: z.uuid(),
  text: caseText(2000),
  needsFollowUp: z.boolean(),
})

// "Referat" (spec 0020, AC-4): the summary, then the optional main points and conclusion.
export const minutesForm = z.object({
  summary: caseText(10000),
  mainPoints: optionalText(10000),
  conclusion: optionalText(4000),
})

// "Leders notat" (spec 0020, AC-5).
export const leaderNoteForm = z.object({ text: caseText(10000) })

export type AgendaForm = z.input<typeof agendaForm>
export type DecisionEntryForm = z.input<typeof decisionEntryForm>
export type MinutesForm = z.input<typeof minutesForm>
export type LeaderNoteForm = z.input<typeof leaderNoteForm>

export const newMeetingForm = z.object({
  id: z.uuid(),
  category: requiredChoice(meetingCategories),
  participantMemberIds: z
    .array(z.uuid())
    .min(1, { message: 'participant_required' })
    .max(maxMeetingParticipants),
  dueOn: requiredDay,
  startsAt: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string({
        error: (issue) => (issue.input === undefined ? 'required' : undefined),
      })
      .regex(meetingTimePattern),
  ),
  // A number input sends text; blank is no value.
  durationMinutes: z.preprocess(
    (v) => (v === '' ? undefined : typeof v === 'string' ? Number(v) : v),
    z
      .number({
        error: (issue) => (issue.input === undefined ? 'required' : undefined),
      })
      .int()
      .min(meetingDuration.min)
      .max(meetingDuration.max),
  ),
  place: optionalText(200),
  purpose: optionalText(500),
  classCode: optional(classCodeSchema),
  title: caseTitleSchema,
  // "Dagsorden" (AC-3, AC-6): filled in from the kind's template, editable before saving.
  agenda: agendaItems.default([]),
})

export type NewMeetingForm = z.input<typeof newMeetingForm>

// "Ny hospitering" (spec 0026, AC-2). "Observatør" is the one observer of a collegial hospitering,
// or the optional "Medansvarlig som er med" on the faglig leder's own, who is always an observer
// and so not sent. The rules across fields are `newHospiteringFormChecked`, which the browser
// runs; the server checks them all again in core.
export const newHospiteringForm = z.object({
  id: z.uuid(),
  category: requiredChoice(hospiteringCategories),
  observedMemberId: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.uuid({
      error: (issue) =>
        issue.input === undefined ? 'observed_required' : undefined,
    }),
  ),
  observerMemberId: optional(z.uuid()),
  dueOn: requiredDay,
  startsAt: optional(z.string().regex(meetingTimePattern)),
  classCode: optional(classCodeSchema),
  arena: requiredChoice(hospiteringArenas),
  arenaDetail: optionalText(200),
  place: optionalText(200),
  purpose: caseText(2000),
  origin: requiredChoice(hospiteringOrigins),
  spotCheckReason: optionalText(1000),
  audience: requiredChoice(hospiteringAudiences),
  title: caseTitleSchema,
})

export type NewHospiteringForm = z.input<typeof newHospiteringForm>

// The plan's own rule (AC-2, AC-3): "Hvorfor uanmeldt?" for a spot check.
function spotCheckIssues(
  value: { readonly origin?: unknown; readonly spotCheckReason?: unknown },
  ctx: z.RefinementCtx,
): void {
  if (value.origin === 'spot_check' && !value.spotCheckReason) {
    ctx.addIssue({
      code: 'custom',
      path: ['spotCheckReason'],
      message: 'required',
    })
  }
}

// What "Ny hospitering" checks across its fields before sending (AC-2): a collegial hospitering
// names its observer (`observer_required`), never the observed teacher (`same_person`), and a spot
// check its reason.
export const newHospiteringFormChecked = newHospiteringForm.superRefine(
  (value, ctx) => {
    if (value.category === 'collegial' && !value.observerMemberId) {
      ctx.addIssue({
        code: 'custom',
        path: ['observerMemberId'],
        message: 'observer_required',
      })
    }
    if (
      value.observerMemberId !== undefined &&
      value.observerMemberId === value.observedMemberId
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['observerMemberId'],
        message: 'same_person',
      })
    }
    spotCheckIssues(value, ctx)
  },
)

// A hospitering's "Planlegging" on the case page (AC-3): the plan without its date, which moves
// with "Flytt hospiteringen".
export const hospiteringPlanForm = z
  .object({
    startsAt: newHospiteringForm.shape.startsAt,
    arena: newHospiteringForm.shape.arena,
    arenaDetail: optionalText(200),
    place: optionalText(200),
    purpose: caseText(2000),
    origin: newHospiteringForm.shape.origin,
    spotCheckReason: optionalText(1000),
  })
  .superRefine(spotCheckIssues)

// "Observasjon" and "Refleksjon" (AC-3).
export const hospiteringTextForm = z.object({ text: caseText(10000) })

// One "Faktiske rettelser" entry (AC-3).
export const factCorrectionForm = z.object({ text: caseText(2000) })

// "Felles avslutning" (AC-3).
export const jointClosingForm = z.object({
  text: caseText(4000),
  nextSteps: optionalText(2000),
})

// "Leders kommentar" (AC-3).
export const leaderCommentForm = z.object({ text: caseText(4000) })

export type HospiteringPlanForm = z.input<typeof hospiteringPlanForm>
export type HospiteringTextForm = z.input<typeof hospiteringTextForm>
export type FactCorrectionForm = z.input<typeof factCorrectionForm>
export type JointClosingForm = z.input<typeof jointClosingForm>
export type LeaderCommentForm = z.input<typeof leaderCommentForm>

// "Flytt hospiteringen" (spec 0026, AC-5): the date, with a reason when it changes.
export const moveHospiteringForm = z.object({
  dueOn: requiredDay,
  reason: optionalText(1000),
})

export type MoveHospiteringForm = z.input<typeof moveHospiteringForm>

// The browser's "Flytt hospiteringen": a changed date needs the reason, and once observed a date
// after `today` is refused (`hospitering_in_future`); the server checks both again in core.
export function moveHospiteringFormFor(base: {
  readonly dueOn: string | undefined
  readonly observed: boolean
  readonly today: string
}) {
  return moveHospiteringForm.superRefine((value, ctx) => {
    if (
      base.observed &&
      typeof value.dueOn === 'string' &&
      value.dueOn > base.today
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['dueOn'],
        message: 'hospitering_in_future',
      })
    }
    if (value.dueOn !== base.dueOn && !value.reason) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required' })
    }
  })
}

// "Endre deltakere" (spec 0026, AC-4): who is observed, and the observer the form names: the
// colleague on a collegial one, the optional medansvarlig beside the faglig leder on theirs.
export const hospiteringPeopleForm = z.object({
  observedMemberId: newHospiteringForm.shape.observedMemberId,
  observerMemberId: newHospiteringForm.shape.observerMemberId,
})

export type HospiteringPeopleForm = z.input<typeof hospiteringPeopleForm>

// The browser's "Endre deltakere": the same people rules as "Ny hospitering" (AC-2), for the
// case's own kind; the server checks them again in core.
export function hospiteringPeopleFormFor(category: string | undefined) {
  return hospiteringPeopleForm.superRefine((value, ctx) => {
    if (category === 'collegial' && !value.observerMemberId) {
      ctx.addIssue({
        code: 'custom',
        path: ['observerMemberId'],
        message: 'observer_required',
      })
    }
    if (
      value.observerMemberId !== undefined &&
      value.observerMemberId === value.observedMemberId
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['observerMemberId'],
        message: 'same_person',
      })
    }
  })
}

// "Flytt møtet" (spec 0020, AC-7): the date, the time and the length in one save, with the place
// and the purpose of "Tid og sted" beside them. A new date needs a reason; the time, the length,
// the place and the purpose need none.
export const moveMeetingForm = z.object({
  dueOn: newMeetingForm.shape.dueOn,
  startsAt: newMeetingForm.shape.startsAt,
  durationMinutes: newMeetingForm.shape.durationMinutes,
  place: optionalText(200),
  purpose: optionalText(500),
  reason: optionalText(1000),
})

export type MoveMeetingForm = z.input<typeof moveMeetingForm>

// The browser's "Flytt møtet": a changed date needs the reason, and while the meeting is held a
// date after `today` is refused (`meeting_in_future`); the server checks both again in core.
export function moveMeetingFormFor(base: {
  readonly dueOn: string | undefined
  readonly held: boolean
  readonly today: string
}) {
  return moveMeetingForm.superRefine((value, ctx) => {
    if (
      base.held &&
      typeof value.dueOn === 'string' &&
      value.dueOn > base.today
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['dueOn'],
        message: 'meeting_in_future',
      })
    }
    if (value.dueOn !== base.dueOn && !value.reason) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required' })
    }
  })
}

// The note a step move may carry, and the reason cancel and reopen need.
export const moveCaseForm = z.object({
  note: optionalText(4000),
})

export const reasonForm = z.object({ reason: caseReasonSchema })

// The move dialog (spec 0018, AC-11): a move the type wants explained, such as a deviation
// closed straight from "Meldt", requires the reason; any other move takes none. The note stays
// optional either way.
export function moveCaseFormFor(needsReason: boolean) {
  return moveCaseForm.extend({
    reason: needsReason ? caseReasonSchema : optionalText(1000),
  })
}

// "Hva det gjelder" on a deviation (spec 0018, AC-4).
export const descriptionForm = z.object({
  text: caseText(10000),
  ...deviationDetails,
})

export function descriptionFormFor(today: string) {
  return descriptionForm.extend({ occurredOn: occurredOnUntil(today) })
}

// "Ansvar og frist": a due date that was set needs a reason to move or clear (AC-12).
export const caseFieldsForm = z.object({
  severity: optional(severitySchema),
  category: optional(categoryKeySchema),
  ownerMemberId: z.uuid(),
  dueOn: optional(z.iso.date()),
  reason: optionalText(1000),
})

// "Fakta" and "Uttalelser" (spec 0018, AC-7): a new entry, shared with the affected teacher at
// once when `share` is ticked. The id is made when the form opens, so a double submit adds one.
export const factEntryForm = z.object({
  id: z.uuid(),
  text: caseText(4000),
  share: z.boolean(),
})

export const statementEntryForm = z.object({
  id: z.uuid(),
  text: caseText(4000),
  givenBy: requiredChoice(deviationPartyRoles),
  share: z.boolean(),
})

const memberPartyRoles: readonly string[] = deviationMemberPartyRoles
const labelPartyRoles: readonly string[] = deviationLabelPartyRoles

// One row of "Parter" as the form holds it: a role, and a member or a label by the role (AC-8).
// The field the role does not use is ignored, so switching the role never blocks a save.
const partyRow = z
  .object({
    role: requiredChoice(deviationPartyRoles),
    memberId: z.string(),
    label: optionalText(80),
  })
  .superRefine((row, ctx) => {
    if (memberPartyRoles.includes(row.role) && !row.memberId) {
      ctx.addIssue({ code: 'custom', path: ['memberId'], message: 'required' })
    }
    if (labelPartyRoles.includes(row.role) && !row.label) {
      ctx.addIssue({ code: 'custom', path: ['label'], message: 'required' })
    }
  })

export const partiesForm = z.object({
  parties: z.array(partyRow).max(maxDeviationParties),
})

// The section content a valid "Parter" form saves.
export function partiesContent(
  value: z.output<typeof partiesForm>,
): DeviationParties {
  return {
    parties: value.parties.map((row) =>
      row.role === 'student' || row.role === 'other'
        ? { role: row.role, label: row.label ?? '' }
        : { role: row.role, memberId: row.memberId },
    ),
  }
}

// "Vurdering" (AC-9) and "Konklusjon" (AC-10).
export const assessmentForm = z.object({
  text: caseText(10000),
  finding: requiredChoice(deviationFindings),
  immediateAction: z.boolean(),
})

export const conclusionForm = z.object({
  text: caseText(10000),
  outcome: requiredChoice(deviationOutcomes),
})

// "Beskrivelse" on a follow up (spec 0019, AC-3): what must be done, and "Når ble behovet
// oppdaget?", which `followUpDescriptionFormFor` keeps from being after today.
export const followUpDescriptionForm = z.object({
  text: caseText(10000),
  foundOn: optional(z.iso.date()),
})

export function followUpDescriptionFormFor(today: string) {
  return followUpDescriptionForm.extend({ foundOn: occurredOnUntil(today) })
}

// "Deloppgaver" being edited (spec 0019, AC-3, AC-4): each row's id is made by the form when the
// row is added, and `done` is carried through unchanged; ticking happens in the read view.
export const subtasksForm = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid(),
        text: caseText(200),
        dueOn: optional(z.iso.date()),
        done: z.boolean(),
      }),
    )
    .max(maxFollowUpSubtasks),
})

export type FollowUpDescriptionForm = z.input<typeof followUpDescriptionForm>
export type SubtasksForm = z.input<typeof subtasksForm>
export type FactEntryForm = z.input<typeof factEntryForm>
export type StatementEntryForm = z.input<typeof statementEntryForm>
export type PartiesForm = z.input<typeof partiesForm>
export type AssessmentForm = z.input<typeof assessmentForm>
export type ConclusionForm = z.input<typeof conclusionForm>

export type ReportDeviationForm = z.input<typeof reportDeviationForm>
export type DescriptionForm = z.input<typeof descriptionForm>
export type CaseFieldsForm = z.input<typeof caseFieldsForm>

// What "Ansvar og frist" held when the person started editing.
export type CaseFieldsBase = {
  readonly severity?: Severity
  readonly category?: string
  readonly ownerMemberId: string
  readonly dueOn?: string
}

// Moving or clearing a due date that was set (AC-12).
export function dueNeedsReason(
  base: Pick<CaseFieldsBase, 'dueOn'>,
  value: { readonly dueOn?: string },
): boolean {
  return base.dueOn !== undefined && value.dueOn !== base.dueOn
}

// The form with the one rule that needs what loaded: a moved or cleared due date needs a reason.
export function caseFieldsFormFor(base: Pick<CaseFieldsBase, 'dueOn'>) {
  return caseFieldsForm.superRefine((value, ctx) => {
    if (dueNeedsReason(base, value) && !value.reason) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required' })
    }
  })
}

// What `updateCaseFields` takes: only the fields that differ, `null` to clear one. JSON drops
// `undefined`, so `null` is the only way to tell "clear this" from "not sent".
export const caseFieldsChange = z.object({
  severity: severitySchema.nullable().optional(),
  category: categoryKeySchema.nullable().optional(),
  ownerMemberId: z.uuid().optional(),
  dueOn: z.iso.date().nullable().optional(),
  reason: optionalText(1000),
})

export type CaseFieldsChange = z.output<typeof caseFieldsChange>

// Only what the person changed from what loaded (AC-12), so a save after a stale answer never
// undoes what someone else changed in the meantime.
export function caseFieldsDiff(
  base: CaseFieldsBase,
  value: z.output<typeof caseFieldsForm>,
): CaseFieldsChange {
  return {
    ...(value.severity !== base.severity
      ? { severity: value.severity ?? null }
      : {}),
    ...(value.category !== base.category
      ? { category: value.category ?? null }
      : {}),
    ...(value.ownerMemberId !== base.ownerMemberId
      ? { ownerMemberId: value.ownerMemberId }
      : {}),
    ...(value.dueOn !== base.dueOn ? { dueOn: value.dueOn ?? null } : {}),
    ...(dueNeedsReason(base, value) && value.reason
      ? { reason: value.reason }
      : {}),
  }
}

// "Meld TEA-avvik" (spec 0021, AC-2): what "Meldingen" holds, shared by the report form and the
// section's edit form. The elevnummer is 1 to 9 digits (`student_reference_invalid`).
const teaReportFields = {
  studentReference: teaStudentReferenceSchema,
  trainingOn: requiredDay,
  teacherMemberId: optional(z.uuid()),
  course: optionalText(200),
  foundOn: requiredDay,
  foundWhere: requiredChoice(teaFoundWhere),
  tskReportedOn: optional(z.iso.date()),
  registrationType: requiredChoice(teaRegistrationTypes),
  cause: optional(z.enum(teaCauses)),
  text: optionalText(4000),
}

// The form adds the error type (the case's category) and the class (the case's class, required
// on this type). The id is made by the browser when the form mounts, so a double submit finds the
// first case.
export const teaReportForm = z.object({
  id: z.uuid(),
  category: requiredChoice(teaErrorTypes),
  classCode: z.preprocess(
    (v) => (v === '' ? undefined : v),
    classCodeSchema.optional().refine((v) => v !== undefined, {
      message: 'required',
    }),
  ),
  ...teaReportFields,
})

// "Meldingen" edited on the case page (AC-4), without the error type and the class.
export const teaReportSectionForm = z.object(teaReportFields)

type TeaDates = {
  readonly trainingOn?: string
  readonly foundOn?: string
  readonly tskReportedOn?: string
  readonly category?: string
}

// The browser's date rules (AC-2), the ones core checks again: no date after `today` (from
// `teaReportOptions`), a found or TSK date not before the training, and no TSK date when the
// training was never reported. Each on its own field.
function teaDateIssues(today: string, errorType: string | undefined) {
  return (value: TeaDates, ctx: z.RefinementCtx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message })
    const { trainingOn, foundOn, tskReportedOn } = value
    if (trainingOn !== undefined && trainingOn > today) {
      issue('trainingOn', 'date_in_future')
    }
    if (foundOn !== undefined && foundOn > today) {
      issue('foundOn', 'date_in_future')
    } else if (foundOn && trainingOn && foundOn < trainingOn) {
      issue('foundOn', 'date_before_training')
    }
    if (tskReportedOn === undefined) return
    if ((value.category ?? errorType) === teaNotRegistered) {
      issue('tskReportedOn', 'tsk_date_not_allowed')
    } else if (tskReportedOn > today) {
      issue('tskReportedOn', 'date_in_future')
    } else if (trainingOn && tskReportedOn < trainingOn) {
      issue('tskReportedOn', 'date_before_training')
    }
  }
}

export function teaReportFormFor(today: string) {
  return teaReportForm.superRefine(teaDateIssues(today, undefined))
}

export function teaReportSectionFormFor(today: string, errorType?: string) {
  return teaReportSectionForm.superRefine(teaDateIssues(today, errorType))
}

export type TeaReportForm = z.input<typeof teaReportForm>
export type TeaReportSectionForm = z.input<typeof teaReportSectionForm>

// The `report` section's content from a parsed form: its own fields only, blank ones left out.
export function teaReportContent(
  value: z.output<typeof teaReportSectionForm>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({
      studentReference: value.studentReference,
      trainingOn: value.trainingOn,
      teacherMemberId: value.teacherMemberId,
      course: value.course,
      foundOn: value.foundOn,
      foundWhere: value.foundWhere,
      tskReportedOn: value.tskReportedOn,
      registrationType: value.registrationType,
      cause: value.cause,
      text: value.text,
    }).filter(([, v]) => v !== undefined),
  )
}

// "Vurdering av meldingen" (AC-4): is it a TEA error, and why.
export const teaTriageForm = z.object({
  isTeaError: requiredChoice(['yes', 'no'] as const),
  text: caseText(4000),
})

export type TeaTriageForm = z.input<typeof teaTriageForm>

export function teaTriageContent(
  value: z.output<typeof teaTriageForm>,
): Record<string, unknown> {
  return { isTeaError: value.isTeaError === 'yes', text: value.text }
}

// A dated step section's day (spec 0021, AC-4): not after `today` (from the page, Europe/Oslo by
// the server's clock) and not before the training date, on its own field. Core checks both again.
function teaDayIssue(
  ctx: z.RefinementCtx,
  path: string,
  day: string | undefined,
  bounds: TeaDayBounds,
) {
  if (day === undefined) return
  if (day > bounds.today) {
    ctx.addIssue({ code: 'custom', path: [path], message: 'date_in_future' })
  } else if (bounds.trainingOn !== undefined && day < bounds.trainingOn) {
    ctx.addIssue({
      code: 'custom',
      path: [path],
      message: 'date_before_training',
    })
  }
}

// The days a TEA step form checks a date against: today and the report's training date.
export type TeaDayBounds = {
  readonly today: string
  readonly trainingOn?: string
}

// "Undersøkelse" (AC-4): the cause found, and what the investigation showed.
export const teaInvestigationForm = z.object({
  cause: requiredChoice(teaCauses),
  text: caseText(10000),
})

export type TeaInvestigationForm = z.input<typeof teaInvestigationForm>

// "Retting i TSK" (AC-4): what was done, and the day it was registered; who registered it and
// whether the school's own student record was fixed too (spec 0035, AC-3). An unticked box is
// kept as none, so only a tick says anything.
export const teaCorrectionForm = z.object({
  action: caseText(4000),
  registeredOn: requiredDay,
  registeredByMemberId: optional(z.uuid()),
  studentRecordUpdated: z
    .boolean()
    .optional()
    .transform((v) => v || undefined),
})

export function teaCorrectionFormFor(bounds: TeaDayBounds) {
  return teaCorrectionForm.superRefine((value, ctx) =>
    teaDayIssue(ctx, 'registeredOn', value.registeredOn, bounds),
  )
}

export type TeaCorrectionForm = z.input<typeof teaCorrectionForm>

// "Varsling" (AC-4): told Statens vegvesen on a day, or judged not reportable with why, and their
// feedback, which may come in later. Only the chosen decision's own field is kept.
export const teaNotificationForm = z.object({
  decision: requiredChoice(teaNotificationDecisions),
  notifiedOn: optional(z.iso.date()),
  reason: optionalText(2000),
  authorityFeedback: optionalText(4000),
})

export function teaNotificationFormFor(bounds: TeaDayBounds) {
  return teaNotificationForm.superRefine((value, ctx) => {
    const required = (path: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message: 'required' })
    if (value.decision === 'notified') {
      if (value.notifiedOn === undefined) required('notifiedOn')
      teaDayIssue(ctx, 'notifiedOn', value.notifiedOn, bounds)
    }
    if (value.decision === 'not_reportable' && value.reason === undefined) {
      required('reason')
    }
  })
}

export type TeaNotificationForm = z.input<typeof teaNotificationForm>

// The `notification` section's content from a parsed form, as its schema's two shapes.
export function teaNotificationContent(
  value: z.output<typeof teaNotificationForm>,
): Record<string, unknown> {
  const feedback =
    value.authorityFeedback === undefined
      ? {}
      : { authorityFeedback: value.authorityFeedback }
  return value.decision === 'notified'
    ? { decision: value.decision, notifiedOn: value.notifiedOn, ...feedback }
    : { decision: value.decision, reason: value.reason, ...feedback }
}

// "Kontroll i TEA" (AC-4), by the faglig leder: the day checked, what it showed, and a note.
export const teaVerificationForm = z.object({
  checkedOn: requiredDay,
  result: requiredChoice(teaVerificationResults),
  text: optionalText(4000),
})

export function teaVerificationFormFor(bounds: TeaDayBounds) {
  return teaVerificationForm.superRefine((value, ctx) =>
    teaDayIssue(ctx, 'checkedOn', value.checkedOn, bounds),
  )
}

export type TeaVerificationForm = z.input<typeof teaVerificationForm>

// A step section's content from a parsed form: blank optional fields left out, as the section
// schemas want them.
export function teaStepContent(
  value: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  )
}
