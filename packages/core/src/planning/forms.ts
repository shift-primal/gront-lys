import { z } from 'zod'
import type { PlanPeriod } from './period.ts'
import {
  executionMethods,
  planLineKinds,
  planPurposes,
  planTextMax,
  planYearRange,
} from './values.ts'

// One schema per plan form (spec 0025), used by TanStack Form in the browser and by the server
// function's validator, as the case forms are. The words of each message live in the UI, keyed
// by the field and the issue code.

// An empty choice ('' from a select or a date input) is no value, as in the case forms.
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (v === '' ? undefined : v), schema.optional())
}

function noNul(s: string) {
  return !s.includes('\u0000')
}

// Required free text: trimmed, never blank.
export function planText(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(noNul, { message: 'no NUL characters' })
}

// Free text that may be left blank: blank or only spaces means none.
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .refine(noNul, { message: 'no NUL characters' })
    .transform((s) => s || undefined)
    .optional()
}

// A choice that must be made: an empty or missing select is `required`.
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

const requiredDay = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.iso.date({
    error: (issue) => (issue.input === undefined ? 'required' : undefined),
  }),
)

const requiredId = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.uuid({
    error: (issue) => (issue.input === undefined ? 'required' : undefined),
  }),
)

const month = z.coerce.number().int().min(1).max(12)

export const planYearSchema = z.coerce
  .number()
  .int()
  .min(planYearRange.min)
  .max(planYearRange.max)

// "Lag årsplan for <år>" (AC-1). The lock date is checked against the year and today in core.
export const createPlanFields = z.object({
  lockOn: requiredDay,
  method: optionalText(planTextMax.method),
})

export const createPlanForm = createPlanFields.extend({
  // Made by the browser when the dialog opens, so a double submit finds the first plan (AC-1).
  id: z.uuid(),
  year: planYearSchema,
  // The suggestions kept ticked (AC-2), by their keys; the server works them out again.
  keep: z.array(z.string().min(1).max(100)).max(1000).optional(),
})

export type CreatePlanFields = z.infer<typeof createPlanFields>
// What the browser's form holds, before the schema reads it.
export type CreatePlanFieldsInput = z.input<typeof createPlanFields>
export type CreatePlanForm = z.infer<typeof createPlanForm>

// "Når" as the form asks it (AC-3): a month, "Fra måned" and "Til måned", or a half year.
export const periodChoices = [
  'month',
  'months',
  'first_half',
  'second_half',
] as const
export type PeriodChoice = (typeof periodChoices)[number]

// "Legg til linje" (AC-3). The reason is asked only after the lock date (AC-4). A plain object,
// so the server's validator can extend it; the browser adds the period checks below, and core
// refuses a period the fields cannot make (`period_outside_year`).
export const planLineFields = z.object({
  memberId: requiredId,
  kind: requiredChoice(planLineKinds),
  classCode: optional(z.string().min(1).max(20)),
  topic: planText(planTextMax.topic),
  when: requiredChoice(periodChoices),
  fromMonth: month,
  toMonth: optional(month),
  purpose: requiredChoice(planPurposes),
  comment: optionalText(planTextMax.comment),
  reason: optionalText(planTextMax.reason),
})

// The browser's form: "Til måned" is needed for a run of months, and never before "Fra måned".
function checkPeriod(
  value: Pick<PlanLineFields, 'when' | 'fromMonth' | 'toMonth'>,
  ctx: z.RefinementCtx,
) {
  if (value.when !== 'months') return
  if (value.toMonth === undefined) {
    ctx.addIssue({ code: 'custom', path: ['toMonth'], message: 'required' })
  } else if (value.toMonth < value.fromMonth) {
    ctx.addIssue({
      code: 'custom',
      path: ['toMonth'],
      message: 'period_reversed',
    })
  }
}

export const planLineFieldsChecked = planLineFields.superRefine(checkPeriod)

export const addPlanLineForm = planLineFields.extend({
  // Made by the browser when the dialog opens, so a double submit finds the first line (AC-18).
  id: z.uuid(),
  planId: z.uuid(),
})

// "Endre linje" (AC-6): every field of the line but its teacher, with the version it was read at.
export const changePlanLineForm = planLineFields
  .omit({ memberId: true })
  .extend({
    lineId: z.uuid(),
    expectedVersion: z.number().int().min(1),
  })

// The browser's "Endre linje": the same period checks as "Legg til linje".
export const changePlanLineFieldsChecked = planLineFields
  .omit({ memberId: true })
  .superRefine(checkPeriod)

export type PlanLineFields = z.infer<typeof planLineFields>
export type PlanLineFieldsInput = z.input<typeof planLineFieldsChecked>
export type AddPlanLineForm = z.infer<typeof addPlanLineForm>
export type ChangePlanLineForm = z.infer<typeof changePlanLineForm>
export type ChangePlanLineFieldsInput = z.input<
  typeof changePlanLineFieldsChecked
>

// "Hvorfor endres planen?" (AC-4): blank means none; core asks for it after the lock date.
export const reasonFields = z.object({
  reason: optionalText(planTextMax.reason),
})

// "Fjern linje" (AC-6).
export const removePlanLineForm = reasonFields.extend({
  lineId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type RemovePlanLineForm = z.infer<typeof removePlanLineForm>

// "Slik gjennomføres veiledning og kontroll" (AC-4): part of the plan, so a reason after the
// lock date.
export const planMethodFields = reasonFields.extend({
  method: planText(planTextMax.method),
})
export const savePlanMethodForm = planMethodFields.extend({
  planId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type PlanMethodFieldsInput = z.input<typeof planMethodFields>
export type SavePlanMethodForm = z.infer<typeof savePlanMethodForm>

// "Endre låsedato" (AC-4).
export const planLockFields = z.object({ lockOn: requiredDay })
export const movePlanLockForm = planLockFields.extend({
  planId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type PlanLockFieldsInput = z.input<typeof planLockFields>
export type MovePlanLockForm = z.infer<typeof movePlanLockForm>

// "Fjern innhold" on a history line (AC-5): why, always.
export const redactPlanEventForm = z.object({
  eventId: z.uuid(),
  reason: planText(planTextMax.reason),
})
export type RedactPlanEventForm = z.infer<typeof redactPlanEventForm>

// The period the form's "Når" fields name; none for a run of months without its end.
export function periodFromFields(
  fields: Pick<PlanLineFields, 'when' | 'fromMonth' | 'toMonth'>,
): PlanPeriod | undefined {
  switch (fields.when) {
    case 'month':
      return { kind: 'month', month: fields.fromMonth }
    case 'months':
      return fields.toMonth === undefined
        ? undefined
        : { kind: 'months', from: fields.fromMonth, to: fields.toMonth }
    case 'first_half':
      return { kind: 'half', half: 1 }
    case 'second_half':
      return { kind: 'half', half: 2 }
  }
}

// The form's "Når" fields for a period, to start an edit from what is saved.
export function fieldsFromPeriod(
  period: PlanPeriod,
): Pick<PlanLineFields, 'when' | 'fromMonth' | 'toMonth'> {
  switch (period.kind) {
    case 'month':
      return { when: 'month', fromMonth: period.month, toMonth: undefined }
    case 'months':
      return { when: 'months', fromMonth: period.from, toMonth: period.to }
    case 'half':
      return {
        when: period.half === 1 ? 'first_half' : 'second_half',
        fromMonth: period.half === 1 ? 1 : 7,
        toMonth: undefined,
      }
  }
}

// "Registrer gjennomført" (AC-7).
export const executionFields = z.object({
  doneOn: requiredDay,
  method: requiredChoice(executionMethods),
  note: planText(planTextMax.note),
  coPresentMemberId: optional(z.uuid()),
  // "Hvorfor ble den gjort etter perioden?" (issue 236): asked only for a date after the line's
  // period, kept as the line's gap reason.
  lateReason: optionalText(planTextMax.reason),
})

// The browser's form: also refuses a date after `today` (from `getPlan`). The server checks
// again in core.
export function executionFieldsFor(today: string) {
  return executionFields.extend({
    doneOn: requiredDay.refine((day) => day <= today, {
      message: 'date_in_future',
    }),
  })
}

export const addPlanExecutionForm = executionFields.extend({
  // Made by the browser when the dialog opens, so a double submit finds the first record.
  id: z.uuid(),
  lineId: z.uuid(),
})

export type ExecutionFields = z.infer<typeof executionFields>
export type ExecutionFieldsInput = z.input<typeof executionFields>
export type AddPlanExecutionForm = z.infer<typeof addPlanExecutionForm>

// "Tell for årsplanen" (AC-9; spec 0026 AC-7): the line, the hospitering and "Hva ble gjort",
// prefilled from the hospitering's purpose.
export const countHospiteringForm = z.object({
  // Made by the browser when the dialog opens, so a double submit finds the first record.
  id: z.uuid(),
  lineId: z.uuid(),
  caseId: z.uuid(),
  note: planText(planTextMax.note),
})

// "Trekk tilbake" on an execution (AC-8): why, always, against the version it was read at.
export const withdrawPlanExecutionFields = z.object({
  reason: planText(planTextMax.reason),
})
export const withdrawPlanExecutionForm = withdrawPlanExecutionFields.extend({
  executionId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type WithdrawPlanExecutionForm = z.infer<
  typeof withdrawPlanExecutionForm
>

// "Bekreft at dette stemmer" on the teacher's own line (AC-10).
export const confirmPlanExecutionForm = z.object({
  executionId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type ConfirmPlanExecutionForm = z.infer<typeof confirmPlanExecutionForm>

export type CountHospiteringForm = z.infer<typeof countHospiteringForm>
export type CountHospiteringFormInput = z.input<typeof countHospiteringForm>

// "Avslutt året" (AC-16): "Hvorfor ble den ikke gjennomført?" for each line still planned or
// overdue, by the line's id. Core checks the list against the lines under the plan's row lock.
export const closePlanFields = z.object({
  gapReasons: z
    .array(z.object({ lineId: z.uuid(), reason: planText(planTextMax.reason) }))
    .max(1000),
})
export const closePlanForm = closePlanFields.extend({
  planId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type ClosePlanFieldsInput = z.input<typeof closePlanFields>
export type ClosePlanForm = z.infer<typeof closePlanForm>

// "Åpne året igjen" (AC-16): why, always.
export const reopenPlanFields = z.object({
  reason: planText(planTextMax.reason),
})
export const reopenPlanForm = reopenPlanFields.extend({
  planId: z.uuid(),
  expectedVersion: z.number().int().min(1),
})
export type ReopenPlanForm = z.infer<typeof reopenPlanForm>
