import { z } from 'zod'
import { addDays, addMonths } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { MemberRole } from '../tenancy/values.ts'
import { cardDaySchema, withinDateBounds } from './teacher.ts'

// The approval period, the health certificate delivery and etterutdanning (spec 0023). The period
// end is the only date SVV decides; the start, the health window and the warning start are worked
// out from it, and every state is computed on read, never stored. Pure: the edge passes today.

// These also generate the `teacher_continuing_education` CHECK.
export const continuingEducationParts = [
  'general',
  'mc',
  'am146',
  'be',
  'heavy',
  's',
  't',
  'leader',
] as const

export const continuingEducationPartSchema = z.enum(continuingEducationParts)
export type ContinuingEducationPart = z.infer<
  typeof continuingEducationPartSchema
>

// The last end a first period of § 36 can have (group 5).
const lastFirstPeriodEnd = '2030-12-31'

// AC-4: the § 24 class group a licence class belongs to. B, B78, B96 and AM147 need the general
// part only (§ 23).
export function classGroupOf(
  code: string,
): ContinuingEducationPart | undefined {
  switch (code) {
    case 'A1':
    case 'A2':
    case 'A':
      return 'mc'
    case 'AM146':
      return 'am146'
    case 'BE':
      return 'be'
    case 'C1':
    case 'C1E':
    case 'C':
    case 'CE':
    case 'D1':
    case 'D1E':
    case 'D':
    case 'DE':
      return 'heavy'
    case 'S':
      return 's'
    case 'T':
      return 't'
    default:
      return undefined
  }
}

// AC-2: a first period of § 36 runs two years from 1 January of the year before its end; a later
// one five years back from its end (§ 18 (6)).
export function periodStart(end: string): string {
  if (end <= lastFirstPeriodEnd) {
    return `${Number(end.slice(0, 4)) - 1}-01-01`
  }
  return addDays(addMonths(end, -60), 1)
}

// AC-2: the last six months of the period (tlf § 18 (5)); 31 December gives 1 July.
export function healthWindowStart(end: string): string {
  return addDays(addMonths(end, -6), 1)
}

// AC-2: etterutdanning turns yellow twelve months before the end.
export function continuingEducationWarnFrom(end: string): string {
  return addDays(addMonths(end, -12), 1)
}

const partRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]

// AC-4: the general part for every teaching role, one part per class group held (from the
// member's active authorisations), and the leader part for the faglig leder only (§ 25).
export function partsOwed(
  role: MemberRole,
  activeClassCodes: readonly string[],
): readonly ContinuingEducationPart[] {
  if (!partRoles.includes(role)) return []
  const groups = new Set(
    activeClassCodes
      .map(classGroupOf)
      .filter((p): p is ContinuingEducationPart => p !== undefined),
  )
  return continuingEducationParts.filter(
    (part) =>
      part === 'general' ||
      groups.has(part) ||
      (part === 'leader' && role === 'faglig_leder'),
  )
}

// One requirement in the current period: nothing to show yet, due (yellow), done, or missing
// after the end (red).
export type RequirementState = 'not_yet' | 'due' | 'done' | 'missing'

function requirementState(
  done: boolean,
  warnFrom: string,
  end: string,
  today: string,
): RequirementState {
  if (done) return 'done'
  if (today > end) return 'missing'
  return today >= warnFrom ? 'due' : 'not_yet'
}

export type ApprovalPeriod = {
  readonly start: string
  readonly end: string
  readonly healthWindowStart: string
  readonly warnFrom: string
}

export function approvalPeriod(end: string): ApprovalPeriod {
  return {
    start: periodStart(end),
    end,
    healthWindowStart: healthWindowStart(end),
    warnFrom: continuingEducationWarnFrom(end),
  }
}

// AC-6: the delivery counts when it lies in the period's health window.
export function healthCounted(
  deliveredOn: string | undefined,
  end: string,
): boolean {
  return (
    deliveredOn !== undefined &&
    deliveredOn >= healthWindowStart(end) &&
    deliveredOn <= end
  )
}

// AC-8 and AC-13: the health certificate's state, undefined without a period end. The board,
// the card and the teacher list all read this.
export function healthState(
  deliveredOn: string | undefined,
  periodEndsOn: string | undefined,
  today: string,
): RequirementState | undefined {
  if (periodEndsOn === undefined) return undefined
  return requirementState(
    healthCounted(deliveredOn, periodEndsOn),
    healthWindowStart(periodEndsOn),
    periodEndsOn,
    today,
  )
}

export type ContinuingEducationRow = {
  readonly id: string
  readonly part: ContinuingEducationPart
  readonly completedOn: string
}

// AC-6: the latest row of the part completed inside the period.
export function partCounted<T extends ContinuingEducationRow>(
  rows: readonly T[],
  part: ContinuingEducationPart,
  end: string,
): T | undefined {
  const start = periodStart(end)
  return rows
    .filter(
      (r) => r.part === part && r.completedOn >= start && r.completedOn <= end,
    )
    .reduce<T | undefined>(
      (latest, r) =>
        latest === undefined || r.completedOn > latest.completedOn ? r : latest,
      undefined,
    )
}

export type ApprovalStatus<T extends ContinuingEducationRow> = {
  readonly period: ApprovalPeriod | undefined
  readonly health: RequirementState | undefined
  readonly healthCounted: boolean
  // Each part owed, in part order, with the row that counts for this period.
  readonly parts: readonly {
    readonly part: ContinuingEducationPart
    readonly row: T | undefined
    readonly state: RequirementState | undefined
  }[]
  // Every other row (a part no longer owed, or an earlier period), latest first (AC-5).
  readonly otherRows: readonly T[]
}

// AC-4 to AC-9: everything the card and the board show for one person.
export function approvalStatus<T extends ContinuingEducationRow>(
  input: {
    readonly role: MemberRole
    readonly periodEndsOn: string | undefined
    readonly healthDeliveredOn: string | undefined
    readonly rows: readonly T[]
    readonly activeClassCodes: readonly string[]
  },
  today: string,
): ApprovalStatus<T> {
  const end = input.periodEndsOn
  const period = end === undefined ? undefined : approvalPeriod(end)
  const parts = partsOwed(input.role, input.activeClassCodes).map((part) => {
    const row =
      end === undefined ? undefined : partCounted(input.rows, part, end)
    return {
      part,
      row,
      state:
        period === undefined
          ? undefined
          : requirementState(
              row !== undefined,
              period.warnFrom,
              period.end,
              today,
            ),
    }
  })
  const counted = new Set(
    parts.map((p) => p.row?.id).filter((id) => id !== undefined),
  )
  return {
    period,
    health: healthState(input.healthDeliveredOn, end, today),
    healthCounted:
      end !== undefined && healthCounted(input.healthDeliveredOn, end),
    parts,
    otherRows: input.rows
      .filter((r) => !counted.has(r.id))
      .toSorted((a, b) => b.completedOn.localeCompare(a.completedOn)),
  }
}

const memberId = z.uuid()
const version = z.int().min(1)

// "Godkjenningsperioden slutter" (AC-1): no date clears it.
export const approvalPeriodFields = z.object({ periodEndsOn: cardDaySchema })
export const approvalPeriodForm = z.object({
  memberId,
  version: version.optional(),
  periodEndsOn: cardDaySchema.optional(),
})

// "Registrer fullført del" (AC-5).
export const continuingEducationFields = z.object({
  part: continuingEducationPartSchema,
  completedOn: cardDaySchema,
})
export const addContinuingEducationForm = continuingEducationFields.extend({
  memberId,
})
export const removeContinuingEducationForm = z.object({
  memberId,
  id: z.uuid(),
})

export type ApprovalPeriodForm = z.infer<typeof approvalPeriodForm>
export type AddContinuingEducationForm = z.infer<
  typeof addContinuingEducationForm
>
export type RemoveContinuingEducationForm = z.infer<
  typeof removeContinuingEducationForm
>

// AC-1: within the card's date bounds.
export function canSetPeriodEnd(
  day: string,
  today: string,
): Result<void, 'invalid_date'> {
  return withinDateBounds(day, today) ? ok() : err('invalid_date')
}

// AC-3 and AC-5: a delivery or a completion is in the card's bounds and not after today.
export function canRecordDoneOn(
  day: string,
  today: string,
): Result<void, 'invalid_date' | 'in_future'> {
  if (!withinDateBounds(day, today)) return err('invalid_date')
  return day > today ? err('in_future') : ok()
}

// Whether a date is 31 December, which AC-1 only warns about.
export function endsOnNewYearsEve(day: string): boolean {
  return day.slice(5) === '12-31'
}
