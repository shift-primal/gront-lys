import { z } from 'zod'
import { addDays, addMonths } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { MemberRole } from '../tenancy/values.ts'
import {
  type CompetencePeriod,
  cardDaySchema,
  withinDateBounds,
} from './teacher.ts'

// The approval period, the health certificate reminder and etterutdanning (spec 0023). The period
// is SVV's to decide, so the leader types it; the health window and the warning start are worked
// out from its end, and every state is computed on read, never stored. Pure: the edge passes today.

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
// Every person is in a period from 1 January 2025 (tlf § 35), and SVV counts a special or faglig
// leder education from that day as a new approval (AC-19).
export const firstPeriodDay = '2025-01-01'

// AC-4: the § 24 class group a licence class belongs to. SVV's guidelines group B96 with BE. B,
// B78 and AM147 need the general part only (§ 23).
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
    case 'B96':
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

// AC-22: B96 gives a teaching right only beside BE (tlf § 9 (1)).
export function b96WithoutBe(activeClassCodes: readonly string[]): boolean {
  return activeClassCodes.includes('B96') && !activeClassCodes.includes('BE')
}

// AC-2: the start the form prefills from the end. A first period of § 36 runs two years from 1
// January of the year before its end; a later one five years back from its end (§ 18 (6)).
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

export type ApprovalPeriod = {
  readonly start: string
  readonly end: string
  readonly healthWindowStart: string
  readonly warnFrom: string
}

export function approvalPeriod(start: string, end: string): ApprovalPeriod {
  return {
    start,
    end,
    healthWindowStart: healthWindowStart(end),
    warnFrom: continuingEducationWarnFrom(end),
  }
}

// AC-19 (SVV practice): an education completed from 2025 covers the period it falls in, or the
// first § 36 period the person is placed in after it. The strict reading of "gyldig ut din neste
// godkjenningsperiode" (#119).
export function newApprovalCovers(
  day: string | undefined,
  period: Pick<ApprovalPeriod, 'start' | 'end'>,
): boolean {
  return (
    day !== undefined &&
    day >= firstPeriodDay &&
    day <= period.end &&
    (day >= period.start || period.end <= lastFirstPeriodEnd)
  )
}

// AC-19: the faglig leder education's day, the earliest one recorded.
export function leaderEducationOn(
  competences: readonly CompetencePeriod[],
): string | undefined {
  return competences
    .filter((c) => c.kind === 'faglig_leder_training')
    .map((c) => c.validFrom)
    .reduce<string | undefined>(
      (earliest, day) =>
        earliest === undefined || day < earliest ? day : earliest,
      undefined,
    )
}

const partRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]

// A current class authorisation as the parts care about it.
export type OwedClass = {
  readonly code: string
  readonly specialEducationOn: string | undefined
}

// AC-4: the general part for every teaching role, one part per class group held (from the
// member's active authorisations, B96 only beside BE), and the leader part for the faglig leder
// only (§ 25).
export function partsOwed(
  role: MemberRole,
  activeClassCodes: readonly string[],
): readonly ContinuingEducationPart[] {
  if (!partRoles.includes(role)) return []
  const codes = b96WithoutBe(activeClassCodes)
    ? activeClassCodes.filter((code) => code !== 'B96')
    : activeClassCodes
  const groups = new Set(
    codes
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

// AC-19: whether a new approval covers an owed part this period: every active class in the group
// has a covering day, or for the leader part, the leader education.
function partCovered(
  part: ContinuingEducationPart,
  classes: readonly OwedClass[],
  leaderOn: string | undefined,
  period: ApprovalPeriod,
): boolean {
  if (part === 'general') return false
  if (part === 'leader') return newApprovalCovers(leaderOn, period)
  const inGroup = classes.filter(
    (c) =>
      classGroupOf(c.code) === part &&
      !(c.code === 'B96' && b96WithoutBe(classes.map((k) => k.code))),
  )
  return (
    inGroup.length > 0 &&
    inGroup.every((c) => newApprovalCovers(c.specialEducationOn, period))
  )
}

// One part in the current period: nothing to show yet, due (yellow), done, covered by a new
// approval, on hold (a covered part while the general part is missing, yellow), or missing after
// the end (red).
export type RequirementState =
  | 'not_yet'
  | 'due'
  | 'done'
  | 'covered'
  | 'on_hold'
  | 'missing'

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

// AC-8: the health certificate reminder: due in the last six months, unconfirmed after the end
// until a new period is typed. Nothing about the certificate is stored; the board turns
// `unconfirmed` red because the period has ended (AC-24), not because a certificate is missing.
export type HealthReminder = 'due' | 'unconfirmed'

export function healthReminder(
  period: Pick<ApprovalPeriod, 'end' | 'healthWindowStart'> | undefined,
  today: string,
): HealthReminder | undefined {
  if (period === undefined || today < period.healthWindowStart) {
    return undefined
  }
  return today > period.end ? 'unconfirmed' : 'due'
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
  period: Pick<ApprovalPeriod, 'start' | 'end'>,
): T | undefined {
  return rows
    .filter(
      (r) =>
        r.part === part &&
        r.completedOn >= period.start &&
        r.completedOn <= period.end,
    )
    .reduce<T | undefined>(
      (latest, r) =>
        latest === undefined || r.completedOn > latest.completedOn ? r : latest,
      undefined,
    )
}

export type ApprovalStatus<T extends ContinuingEducationRow> = {
  readonly period: ApprovalPeriod | undefined
  readonly health: HealthReminder | undefined
  // Each part owed, in part order, with the row that counts for this period.
  readonly parts: readonly {
    readonly part: ContinuingEducationPart
    readonly row: T | undefined
    readonly state: RequirementState | undefined
  }[]
  // Every other row (a part no longer owed, or an earlier period), latest first (AC-5).
  readonly otherRows: readonly T[]
}

// AC-4 to AC-9, AC-19 and AC-20: everything the card and the board show for one person.
export function approvalStatus<T extends ContinuingEducationRow>(
  input: {
    readonly role: MemberRole
    readonly period:
      | { readonly startsOn: string; readonly endsOn: string }
      | undefined
    readonly rows: readonly T[]
    readonly activeClasses: readonly OwedClass[]
    readonly leaderEducationOn: string | undefined
  },
  today: string,
): ApprovalStatus<T> {
  const period =
    input.period === undefined
      ? undefined
      : approvalPeriod(input.period.startsOn, input.period.endsOn)
  const owed = partsOwed(
    input.role,
    input.activeClasses.map((c) => c.code),
  ).map((part) => {
    const row =
      period === undefined ? undefined : partCounted(input.rows, part, period)
    if (period === undefined) return { part, row, state: undefined }
    const state = requirementState(
      row !== undefined,
      period.warnFrom,
      period.end,
      today,
    )
    const covered =
      state !== 'done' &&
      partCovered(part, input.activeClasses, input.leaderEducationOn, period)
    return { part, row, state: covered ? ('covered' as const) : state }
  })
  const generalMissing = owed.some(
    (p) => p.part === 'general' && p.state === 'missing',
  )
  const parts = owed.map((p) =>
    p.state === 'covered' && generalMissing
      ? { ...p, state: 'on_hold' as const }
      : p,
  )
  const counted = new Set(
    parts.map((p) => p.row?.id).filter((id) => id !== undefined),
  )
  return {
    period,
    health: healthReminder(period, today),
    parts,
    otherRows: input.rows
      .filter((r) => !counted.has(r.id))
      .toSorted((a, b) => b.completedOn.localeCompare(a.completedOn)),
  }
}

const memberId = z.uuid()
const version = z.int().min(1)

// "Godkjenningsperioden startet" and "slutter" (AC-1): the start before the end. The issue on
// `periodStartsOn` is `start_not_before_end`.
function periodIsWhole(
  value: {
    readonly periodStartsOn?: string | undefined
    readonly periodEndsOn?: string | undefined
  },
  ctx: z.RefinementCtx,
) {
  if (
    value.periodStartsOn !== undefined &&
    value.periodEndsOn !== undefined &&
    value.periodStartsOn >= value.periodEndsOn
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'start_not_before_end',
      path: ['periodStartsOn'],
    })
  }
}

export const approvalPeriodFields = z
  .object({ periodStartsOn: cardDaySchema, periodEndsOn: cardDaySchema })
  .superRefine(periodIsWhole)
// Both dates, or neither to clear the period. The issue is `period_incomplete`.
export const approvalPeriodForm = z
  .object({
    memberId,
    version: version.optional(),
    periodStartsOn: cardDaySchema.optional(),
    periodEndsOn: cardDaySchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (
      (value.periodStartsOn === undefined) !==
      (value.periodEndsOn === undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'period_incomplete',
        path: ['periodStartsOn'],
      })
    }
    periodIsWhole(value, ctx)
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

// AC-1: both within the card's date bounds, the start before the end.
export function canSetPeriod(
  start: string,
  end: string,
  today: string,
): Result<void, 'invalid_date' | 'start_not_before_end'> {
  if (!withinDateBounds(start, today) || !withinDateBounds(end, today)) {
    return err('invalid_date')
  }
  return start < end ? ok() : err('start_not_before_end')
}

// AC-5 and AC-21: a completion is in the card's bounds and not after today.
export function canRecordDoneOn(
  day: string,
  today: string,
): Result<void, 'invalid_date' | 'in_future'> {
  if (!withinDateBounds(day, today)) return err('invalid_date')
  return day > today ? err('in_future') : ok()
}

// AC-1: what a period's dates warn about, without blocking the save.
export type PeriodWarning =
  | 'end_not_new_years_eve'
  | 'start_not_new_year'
  | 'start_before_2025'
  | 'unusual_length'

export function periodWarnings(
  start: string | undefined,
  end: string | undefined,
): readonly PeriodWarning[] {
  const warnings: PeriodWarning[] = []
  if (end !== undefined && end.slice(5) !== '12-31') {
    warnings.push('end_not_new_years_eve')
  }
  if (start !== undefined && start.slice(5) !== '01-01') {
    warnings.push('start_not_new_year')
  }
  if (start !== undefined && start < firstPeriodDay) {
    warnings.push('start_before_2025')
  }
  if (start !== undefined && end !== undefined && start < end) {
    const years = [1, 2, 3, 4, 5, 6].find(
      (n) => addDays(addMonths(start, 12 * n), -1) === end,
    )
    if (years === undefined || years < 2) warnings.push('unusual_length')
  }
  return warnings
}
