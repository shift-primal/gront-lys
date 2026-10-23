import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import type { CaseTarget } from '../access/case.ts'
import type { MemberRole } from '../tenancy/values.ts'
import { caseListNone, type ListedCase } from './list.ts'
import { caseReference } from './registry.ts'
import { teaBackfillKey, teaBackfillShown } from './tea-backfill.ts'
import type { CaseStage } from './values.ts'

// The section key Saker reads for the backfill rule, and nothing else (spec 0021, AC-5).
export const sakerSectionKeys = { report: [teaBackfillKey] } as const

// The kind chips (spec 0032, AC-14), as `?type=` holds them, and the case type each one is.
export const sakerKinds = ['avv', 'tea', 'til', 'hos', 'mot'] as const
export type SakerKind = (typeof sakerKinds)[number]

export const sakerKindTypes = {
  avv: 'deviation',
  tea: 'tea_deviation',
  til: 'follow_up',
  hos: 'hospitering',
  mot: 'meeting',
} as const satisfies Record<SakerKind, string>

export type SakerType = (typeof sakerKindTypes)[SakerKind]

// The kinds a role is offered a chip for: the rule the five old lists used for their nav entries,
// so office never sees Hospitering (spec 0026, AC-8). What a role sees inside a kind is RLS's call.
export function sakerKindsFor(role: MemberRole): readonly SakerKind[] {
  return role === 'office'
    ? sakerKinds.filter((kind) => kind !== 'hos')
    : sakerKinds
}

export const sakerStatuses = ['open', 'closed', 'all'] as const
export type SakerStatus = (typeof sakerStatuses)[number]

export const sakerOwners = ['all', 'me'] as const
export type SakerOwner = (typeof sakerOwners)[number]

// A licence class code as the table keeps them (`B`, `AM146`), or `_none` for "Uten klasse".
const classCodePattern = /^[A-Z0-9]{1,10}$/

// The filters, as the URL and the server function take them (`type`, `status`, `owner`, `class`).
// Every field falls back to its default on a value it does not know, never an error.
export const sakerFilters = z.object({
  type: z.enum(sakerKinds).optional().catch(undefined),
  status: z.enum(sakerStatuses).catch('open'),
  owner: z.enum(sakerOwners).catch('all'),
  class: z
    .string()
    .refine((c) => c === caseListNone || classCodePattern.test(c))
    .optional()
    .catch(undefined),
})

export type SakerFilters = z.output<typeof sakerFilters>

export const defaultSakerFilters: SakerFilters = {
  status: 'open',
  owner: 'all',
}

// "Filtrer (n)": how many of the sheet's filters are away from their default (the kind is a chip).
export function sakerFilterCount(filters: SakerFilters): number {
  return [
    filters.status !== 'open',
    filters.owner !== 'all',
    filters.class !== undefined,
  ].filter(Boolean).length
}

export function sameSakerFilters(a: SakerFilters, b: SakerFilters): boolean {
  return (
    a.type === b.type &&
    a.status === b.status &&
    a.owner === b.owner &&
    a.class === b.class
  )
}

// The stages a status keeps: Lukket is closed and cancelled together; Alle is every stage.
export function sakerStages(
  status: SakerStatus,
): readonly CaseStage[] | undefined {
  switch (status) {
    case 'open':
      return ['new', 'in_progress']
    case 'closed':
      return ['closed', 'cancelled']
    case 'all':
      return undefined
  }
}

const dayMs = 86_400_000

// Above any due day a case may hold, so an undated open case sorts after every dated one.
export const sakerNoDue = 2_147_483_647

// A case's place in Saker (spec 0032, AC-14), as four numbers that sort ascending: open before
// closed; among open ones overdue first, then by due date with undated last; among closed ones
// the latest closed first; then newest (number descending). `listCases` runs the same key in SQL,
// so the cursor's key and the database agree on every row. The closing time is in whole
// milliseconds, as the database driver reads it.
export type SakerKey = readonly [number, number, number, number]

export function caseUrgencyKey(
  c: {
    readonly stage: CaseStage
    readonly dueOn: string | undefined
    readonly closedAt: Date | undefined
    readonly number: number
  },
  today: string,
): SakerKey {
  const open = c.stage === 'new' || c.stage === 'in_progress'
  if (!open) return [1, 0, -(c.closedAt?.getTime() ?? 0), -c.number]
  return [
    0,
    c.dueOn !== undefined && c.dueOn < today ? 0 : 1,
    c.dueOn === undefined
      ? sakerNoDue
      : Date.parse(`${c.dueOn}T00:00:00Z`) / dayMs,
    -c.number,
  ]
}

const keyPart = z.number().int().min(-1e15).max(1e15)

// "Vis flere": the last row's key and id, with the filters it was made for. A cursor for another
// filter set (or a malformed one) is page one.
export const sakerCursor = z
  .object({
    key: z.tuple([keyPart, keyPart, keyPart, keyPart]).readonly(),
    id: z.uuid(),
    filters: sakerFilters,
  })
  .optional()
  .catch(undefined)

export type SakerCursor = NonNullable<z.output<typeof sakerCursor>>

export function sakerCursorFor(
  cursor: SakerCursor | undefined,
  filters: SakerFilters,
): SakerCursor | undefined {
  return cursor && sameSakerFilters(cursor.filters, filters)
    ? cursor
    : undefined
}

// One row of Saker (spec 0032, AC-14): the spine a row shows, of any kind.
export type SakerRow = {
  readonly reference: string
  readonly kind: string
  readonly title: string
  readonly stepKey: string
  readonly stage: CaseStage
  readonly dueOn?: string
  // The Oslo day it closed or was cancelled, for the second line of a closed row.
  readonly closedOn?: string
  // A historic TEA registration, shown only to a viewer who reads its report.
  readonly backfill: boolean
  readonly ownerName?: string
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

export function sakerRow(
  actor: AccessActor,
  listed: ListedCase,
  closedOn?: string,
): SakerRow {
  const report = listed.sectionValues?.report
  return {
    reference: caseReference(listed.type, listed.number),
    kind: listed.type,
    title: listed.title,
    stepKey: listed.step,
    stage: listed.stage,
    dueOn: listed.dueOn,
    ...(closedOn ? { closedOn } : {}),
    backfill: teaBackfillShown(
      actor,
      targetOf(listed),
      report?.[teaBackfillKey],
    ),
    ownerName: listed.ownerName,
  }
}
