import { z } from 'zod'
import { deviationCategories, deviationFoundBy } from './types/deviation.ts'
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

// A date after today, Europe/Oslo, as the server's clock gives it (spec 0018, AC-3). The server
// checks again in core; this only shows the message before a request is sent.
function refuseFuture(today: string) {
  return (
    value: { readonly occurredOn?: string },
    ctx: z.RefinementCtx,
  ): void => {
    if (value.occurredOn !== undefined && value.occurredOn > today) {
      ctx.addIssue({
        code: 'custom',
        path: ['occurredOn'],
        message: 'date_in_future',
      })
    }
  }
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
  return reportDeviationForm.superRefine(refuseFuture(today))
}

// The note a step move may carry, and the reason cancel and reopen need.
export const moveCaseForm = z.object({
  note: optionalText(4000),
})

export const reasonForm = z.object({ reason: caseReasonSchema })

// "Hva det gjelder" on a deviation (spec 0018, AC-4).
export const descriptionForm = z.object({
  text: caseText(10000),
  ...deviationDetails,
})

export function descriptionFormFor(today: string) {
  return descriptionForm.superRefine(refuseFuture(today))
}

// "Ansvar og frist": a due date that was set needs a reason to move or clear (AC-12).
export const caseFieldsForm = z.object({
  severity: optional(severitySchema),
  category: optional(categoryKeySchema),
  ownerMemberId: z.uuid(),
  dueOn: optional(z.iso.date()),
  reason: optionalText(1000),
})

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
