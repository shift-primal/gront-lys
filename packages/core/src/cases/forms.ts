import { z } from 'zod'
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

const classCodeSchema = z.string().min(1).max(20)

export const reportDeviationForm = z.object({
  // Made by the browser when the form mounts, so a double submit finds the first case (AC-2).
  id: z.uuid(),
  title: caseTitleSchema,
  text: caseText(10000),
  severity: optional(severitySchema),
  classCode: optional(classCodeSchema),
})

// The note a step move may carry, and the reason cancel and reopen need.
export const moveCaseForm = z.object({
  note: optionalText(4000),
})

export const reasonForm = z.object({ reason: caseReasonSchema })

export const descriptionForm = z.object({ text: caseText(10000) })

// "Ansvar og frist": a due date that was set needs a reason to move or clear (AC-12).
export const caseFieldsForm = z.object({
  severity: optional(severitySchema),
  ownerMemberId: z.uuid(),
  dueOn: optional(z.iso.date()),
  reason: optionalText(1000),
})

export type ReportDeviationForm = z.input<typeof reportDeviationForm>
export type CaseFieldsForm = z.input<typeof caseFieldsForm>

// What "Ansvar og frist" held when the person started editing.
export type CaseFieldsBase = {
  readonly severity?: Severity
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
    ...(value.ownerMemberId !== base.ownerMemberId
      ? { ownerMemberId: value.ownerMemberId }
      : {}),
    ...(value.dueOn !== base.dueOn ? { dueOn: value.dueOn ?? null } : {}),
    ...(dueNeedsReason(base, value) && value.reason
      ? { reason: value.reason }
      : {}),
  }
}
