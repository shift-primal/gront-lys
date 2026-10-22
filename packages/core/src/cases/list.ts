import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import {
  type AudienceMatch,
  type CaseTarget,
  inAudience,
} from '../access/case.ts'
import { addDays, osloDay } from '../oslo.ts'
import type { DeputyArea, MemberRole } from '../tenancy/values.ts'
import type { CasePerson } from './case.ts'
import { daysLeft, isOverdue } from './due.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
  caseTypes,
} from './registry.ts'
import { followUpCategories, followUpControl } from './types/follow-up.ts'
import {
  type Audience,
  type CasePersonRole,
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
  // The stages to keep, in place of `status`'s (spec 0020, AC-14: "Tidligere" keeps closed and
  // cancelled meetings together); none to use `status`.
  readonly stages?: readonly CaseStage[] | undefined
  // Only cases this member owns or is on as affected or controller (spec 0019, AC-12, "Gjelder
  // meg"); none for every case the viewer sees.
  readonly involvingMemberId?: string | undefined
  // Empty is every level, "Ikke satt" included.
  readonly severity: readonly CaseListSeverity[]
  // A class code, `_none`, or none for every class.
  readonly classCode?: string | undefined
  // A category key, `_none`, or none for every category.
  readonly category?: string | undefined
  // One step within the status's stages ("Til kontroll", spec 0019); none for every step.
  readonly step?: string | undefined
  // Only cases this member owns ("Ansvarlig"); none for every owner.
  readonly ownerMemberId?: string | undefined
  // Only cases this member is on as controller (`kontroll=meg`).
  readonly controllerMemberId?: string | undefined
  // Only meetings this member takes part in: they own it or are on it as participant (spec 0020,
  // AC-14, "Deltaker").
  readonly attendingMemberId?: string | undefined
  // Only cases this member is on in one of these roles (spec 0026, AC-8: a hospitering's "Lærer",
  // the observed).
  readonly personAs?:
    | {
        readonly memberId: string
        readonly roles: readonly CasePersonRole[]
      }
    | undefined
  // A due date window on open cases only: before a day (overdue), or from one day through
  // another (the next 7 days). Any window leaves out closed and cancelled cases, and those with
  // no due date.
  readonly due?: CaseListDue | undefined
  // Only cases whose section holds these values (spec 0021, AC-10: the TEA list's "Lærer" and
  // "Oppdaget"), on rows where the viewer reads that section; none for every case.
  readonly section?: CaseListSectionMatch | undefined
}

// A match on one section's saved content: each key equal to its value, and one date key within a
// range (ISO dates, both ends included). `readers` keeps only the rows where the viewer reads the
// section, so a filter never sorts rows by a value the viewer cannot see (`audienceMatch` of the
// section's readers).
export type CaseListSectionMatch = {
  readonly key: string
  readonly equals?: Readonly<Record<string, string>>
  readonly range?: {
    readonly key: string
    readonly from?: string | undefined
    readonly through?: string | undefined
  }
  readonly readers: AudienceMatch
}

export type CaseListDue = {
  readonly before?: string
  readonly from?: string
  readonly through?: string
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
  readonly id: string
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
  // When it closed or was cancelled; none while open.
  readonly closedAt: Date | undefined
  readonly createdAt: Date
  readonly people: readonly CasePerson[]
  readonly reporterName: string | undefined
  // The few section values a list asked for (spec 0021, AC-10), by section and key, text only: a
  // section not saved, or a key not in it, is absent. Core decides per row who sees them.
  readonly sectionValues?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >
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

// A leader of the school's follow ups: "Alle" by default, and "Til kontroll" shows every follow
// up in control they see rather than only those they control.
function leadsFollowUps(role: MemberRole): boolean {
  return role === 'faglig_leder' || role === 'deputy_lead'
}

export function defaultCaseListInvolving(role: MemberRole): CaseListInvolving {
  return leadsFollowUps(role) ? 'alle' : 'meg'
}

// "Meg" in "Ansvarlig" and in `kontroll=meg`: the viewer, so the URL never holds their id.
export const caseListMe = 'meg'

// "Status" on follow ups: spec 0018's stage choices plus `for_control`, "Til kontroll", a step
// inside the in progress stage.
export const followUpListStatuses = [
  'open',
  'new',
  'in_progress',
  'for_control',
  'closed',
  'cancelled',
  'all',
] as const
export type FollowUpListStatus = (typeof followUpListStatuses)[number]

// The stage `for_control` sits in (spec 0019, AC-1: "in progress").
const followUpControlStage = 'in_progress'

// "Frist": past due (`overdue`), due from today through 7 days on (`week`, the same week as spec
// 0007's "due within a week" badge), or every case (`all`, the default). The first two count
// open follow ups only.
export const followUpListDues = ['overdue', 'week', 'all'] as const
export type FollowUpListDue = (typeof followUpListDues)[number]
export const defaultFollowUpListDue: FollowUpListDue = 'all'
export const followUpWeekDays = 7

const followUpCategory = z
  .string()
  .refine(
    (c) =>
      c === caseListNone ||
      (followUpCategories as readonly string[]).includes(c),
  )

// The follow up list's filters as the URL and the server function take them. Every field falls
// back to its default on a value it does not know, like the deviation list's: "Ansvarlig",
// "Gjelder", `kontroll` and "Hva slags" to none (every owner, the viewer's default, every case,
// every category), "Frist" to `all`.
export const followUpListFilters = z.object({
  status: z.enum(followUpListStatuses).catch(defaultCaseListStatus),
  involving: z.enum(caseListInvolving).optional().catch(undefined),
  // `meg` or a member id; whether the id is an active member is checked at the edge.
  owner: z
    .union([z.literal(caseListMe), z.uuid()])
    .optional()
    .catch(undefined),
  // `meg`: only the follow ups the viewer controls (the "Til kontroll" preset for non-leaders).
  controller: z.literal(caseListMe).optional().catch(undefined),
  due: z.enum(followUpListDues).catch(defaultFollowUpListDue),
  category: followUpCategory.optional().catch(undefined),
})

export type FollowUpListFilters = z.output<typeof followUpListFilters>

// The three preset links above the filters (AC-12), each a whole set of filters, the rest at
// their defaults: "Forfalt" (`?frist=overdue`), "Mine" (`?ansvarlig=meg`) and "Til kontroll"
// (`?status=for_control`, plus `kontroll=meg` for everyone but leaders, who see every one).
export const followUpListPresetKeys = ['overdue', 'mine', 'control'] as const
export type FollowUpListPresetKey = (typeof followUpListPresetKeys)[number]

export type FollowUpListPreset = {
  readonly key: FollowUpListPresetKey
  readonly filters: FollowUpListFilters
}

const plainFollowUpList: FollowUpListFilters = {
  status: defaultCaseListStatus,
  involving: undefined,
  owner: undefined,
  controller: undefined,
  due: defaultFollowUpListDue,
  category: undefined,
}

export function followUpListPresets(
  role: MemberRole,
): readonly FollowUpListPreset[] {
  return [
    { key: 'overdue', filters: { ...plainFollowUpList, due: 'overdue' } },
    { key: 'mine', filters: { ...plainFollowUpList, owner: caseListMe } },
    {
      key: 'control',
      filters: {
        ...plainFollowUpList,
        status: 'for_control',
        controller: leadsFollowUps(role) ? undefined : caseListMe,
      },
    },
  ]
}

// `kontroll=meg` holds only with "Til kontroll" as the status. It has no control of its own on the
// page, so once the status moves off control it would narrow the list unseen; it goes instead.
export function followUpListController(
  filters: Pick<FollowUpListFilters, 'status' | 'controller'>,
): FollowUpListFilters['controller'] {
  return filters.status === 'for_control' ? filters.controller : undefined
}

// The follow up filters as `listCases` runs them, for one viewer on one Oslo day. `today` is the
// Oslo date of the edge's `now`, never the database clock. "Ansvarlig" is none, `meg`, or a
// member id the edge has already found active.
export function followUpCaseListFilters(
  filters: FollowUpListFilters,
  viewer: { readonly memberId: string; readonly role: MemberRole },
  today: string,
): CaseListFilters {
  const involving = filters.involving ?? defaultCaseListInvolving(viewer.role)
  const me = (value: string | undefined) =>
    value === caseListMe ? viewer.memberId : value
  const { status } = filters
  return {
    status: status === 'for_control' ? followUpControlStage : status,
    step: status === 'for_control' ? followUpControl.to : undefined,
    severity: [],
    classCode: undefined,
    category: filters.category,
    involvingMemberId: involving === 'meg' ? viewer.memberId : undefined,
    ownerMemberId: me(filters.owner),
    controllerMemberId: me(followUpListController(filters)),
    due: dueWindow(filters.due, today),
  }
}

function dueWindow(
  due: FollowUpListDue,
  today: string,
): CaseListDue | undefined {
  switch (due) {
    case 'overdue':
      return { before: today }
    case 'week':
      return { from: today, through: addDays(today, followUpWeekDays) }
    case 'all':
      return undefined
  }
}
