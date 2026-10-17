import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import { osloDay } from '../oslo.ts'
import type { DeputyArea, MemberRole } from '../tenancy/values.ts'
import type { CasePerson } from './case.ts'
import { daysLeft, isOverdue } from './due.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
  caseTypes,
} from './registry.ts'
import {
  type Audience,
  type CaseStage,
  isFrozen,
  type Severity,
  severities,
} from './values.ts'

// The case list (spec 0018, AC-13, AC-14): newest first by number, 50 a page, filters in the URL.

// "Uten klasse" and "Ikke satt" in a filter. Never a class code or a category key.
export const caseListNone = '_none'
export const caseListPageSize = 50

// The status filter works on the stage; `open` (new or in progress) is the default.
export const caseListStatuses = [
  'open',
  'new',
  'in_progress',
  'closed',
  'cancelled',
  'all',
] as const
export type CaseListStatus = (typeof caseListStatuses)[number]

export const defaultCaseListStatus: CaseListStatus = 'open'

// The stages a status filter keeps; none for `all`.
export function caseListStages(
  status: CaseListStatus,
): readonly CaseStage[] | undefined {
  switch (status) {
    case 'open':
      return ['new', 'in_progress']
    case 'all':
      return undefined
    default:
      return [status]
  }
}

export const caseListSeverities = [...severities, caseListNone] as const
export type CaseListSeverity = (typeof caseListSeverities)[number]

// A licence class code as the table keeps them (`B`, `AM146`). Whether it is a real class is
// checked against `licence_class` at the edge.
const classCodePattern = /^[A-Z0-9]{1,10}$/

// One value or a list (`?severity=high&severity=critical`). Unknown values are dropped and
// repeats folded, so a bad value falls back to the default (all levels), never an error.
const severityListSchema = z
  .unknown()
  .optional()
  .transform((value): readonly CaseListSeverity[] => {
    const values = Array.isArray(value) ? value : [value]
    return caseListSeverities.filter((s) => values.includes(s))
  })

// The filters, as both the URL and the server function take them. Every field falls back to
// its default on a value it does not know (AC-14).
export function caseListFiltersFor(categories: readonly string[]) {
  const category = z
    .string()
    .refine((c) => c === caseListNone || categories.includes(c))
  return z.object({
    status: z.enum(caseListStatuses).catch(defaultCaseListStatus),
    severity: severityListSchema,
    classCode: z
      .string()
      .refine((c) => c === caseListNone || classCodePattern.test(c))
      .optional()
      .catch(undefined),
    category: category.optional().catch(undefined),
  })
}

export type CaseListFilters = {
  readonly status: CaseListStatus
  // Only cases this member owns or is on as affected or controller (spec 0019, AC-12, "Gjelder
  // meg"); none for every case the viewer sees.
  readonly involvingMemberId?: string | undefined
  // Empty is every level, "Ikke satt" included.
  readonly severity: readonly CaseListSeverity[]
  // A class code, `_none`, or none for every class.
  readonly classCode?: string | undefined
  // A category key, `_none`, or none for every category.
  readonly category?: string | undefined
}

// The page boundary: the last row's number. A malformed one is page one (AC-14).
export const caseListCursor = z
  .number()
  .int()
  .min(1)
  .max(2_147_483_647)
  .optional()
  .catch(undefined)

// Whether the filters are all at their default, for the empty state's "Nullstill filter".
export function isDefaultCaseList(filters: CaseListFilters): boolean {
  return (
    filters.status === defaultCaseListStatus &&
    filters.severity.length === 0 &&
    filters.classCode === undefined &&
    filters.category === undefined
  )
}

// A case as the list reads it (spine columns only, never a section), with every person on it,
// so each row has its full `CaseTarget`, and the names it may show. A member with no name
// (anonymised) has none.
export type ListedCase = {
  readonly type: string
  readonly number: number
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  readonly severity: Severity | undefined
  readonly classLabel: string | undefined
  readonly area: DeputyArea | undefined
  readonly audience: Audience
  readonly category: string | undefined
  readonly ownerMemberId: string
  readonly ownerName: string | undefined
  readonly dueOn: string | undefined
  readonly createdAt: Date
  readonly people: readonly CasePerson[]
  readonly reporterName: string | undefined
}

// One row the viewer sees (AC-13). `ownerName` none reads "Navn fjernet". `reporter` is there
// only when the viewer may see who reported; its `name` none reads "Navn fjernet".
export type CaseListRow = {
  readonly reference: string
  readonly type: string
  // The created date in Europe/Oslo, YYYY-MM-DD.
  readonly createdOn: string
  readonly category: string | undefined
  readonly classLabel: string | undefined
  readonly title: string
  readonly severity: Severity | undefined
  readonly stage: CaseStage
  readonly step: string
  readonly ownerName: string | undefined
  readonly dueOn: string | undefined
  // Past its due date in Europe/Oslo while open (spec 0019, AC-12, the "Frist" badge).
  readonly overdue: boolean
  // Calendar days since the created date in Europe/Oslo; open cases only.
  readonly ageDays: number | undefined
  readonly reporter: { readonly name: string | undefined } | undefined
}

function targetOf(listed: ListedCase): CaseTarget {
  return {
    type: listed.type,
    step: listed.step,
    ownerMemberId: listed.ownerMemberId,
    audience: listed.audience,
    area: listed.area,
    people: listed.people,
  }
}

// "Meldt av" (AC-13, AC-16): shown where the viewer reads every person on the case
// (`peopleReaders`, on the row's full target), or to the reporter themself. An affected teacher
// who is nothing else never learns who reported.
export function showsReporter(
  actor: AccessActor,
  listed: ListedCase,
  types: CaseTypeRegistry = caseTypes,
): boolean {
  const def = caseTypeOf(listed.type, types)
  if (inAudience(actor, targetOf(listed), def.peopleReaders)) return true
  return (
    actor.kind === 'member' &&
    listed.people.some(
      (p) => p.memberId === actor.memberId && p.role === 'reporter',
    )
  )
}

// Calendar days from the Oslo date a case was created to today's Oslo date.
export function caseAgeDays(createdAt: Date, now: Date): number {
  return Math.max(0, -daysLeft(osloDay(createdAt), now))
}

export function caseListRow(
  actor: AccessActor,
  listed: ListedCase,
  now: Date,
  types: CaseTypeRegistry = caseTypes,
): CaseListRow {
  const hasReporter = listed.people.some((p) => p.role === 'reporter')
  return {
    reference: caseReference(listed.type, listed.number, types),
    type: listed.type,
    createdOn: osloDay(listed.createdAt),
    category: listed.category,
    classLabel: listed.classLabel,
    title: listed.title,
    severity: listed.severity,
    stage: listed.stage,
    step: listed.step,
    ownerName: listed.ownerName,
    dueOn: listed.dueOn,
    overdue:
      !isFrozen(listed.stage) &&
      listed.dueOn !== undefined &&
      isOverdue(listed.dueOn, now),
    ageDays: isFrozen(listed.stage)
      ? undefined
      : caseAgeDays(listed.createdAt, now),
    reporter:
      hasReporter && showsReporter(actor, listed, types)
        ? { name: listed.reporterName }
        : undefined,
  }
}

// The follow up list (spec 0019, AC-12). "Gjelder": the cases the viewer owns or is on as
// affected or controller (`meg`), or every case they see (`alle`). Left out of the URL it is
// the viewer's default: every case for a leader, theirs for everyone else.
export const caseListInvolving = ['meg', 'alle'] as const
export type CaseListInvolving = (typeof caseListInvolving)[number]

// The person roles "Gjelder meg" counts, beside owning the case.
export const caseListInvolvingRoles = ['affected', 'controller'] as const

export function defaultCaseListInvolving(role: MemberRole): CaseListInvolving {
  return role === 'faglig_leder' || role === 'deputy_lead' ? 'alle' : 'meg'
}

// The follow up list's filters as the URL and the server function take them. Every field falls
// back to its default on a value it does not know, like the deviation list's.
export const followUpListFilters = z.object({
  status: z.enum(caseListStatuses).catch(defaultCaseListStatus),
  involving: z.enum(caseListInvolving).optional().catch(undefined),
})

export type FollowUpListFilters = z.output<typeof followUpListFilters>
