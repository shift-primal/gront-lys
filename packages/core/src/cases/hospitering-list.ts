import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import type { MemberRole } from '../tenancy/values.ts'
import type { CaseListFilters, ListedCase } from './list.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
  caseTypes,
} from './registry.ts'
import { hospiteringCategories } from './types/hospitering.ts'
import type { CaseStage } from './values.ts'

// "Hospitering" (spec 0026, AC-8): "Kommende" lists every planned or observed hospitering,
// earliest date first, and "Tidligere" every closed or cancelled one, latest date first, 50 a
// page with a keyset on the date and the number, as "Møter" (spec 0020, AC-14).

export const hospiteringListTabs = ['kommende', 'tidligere'] as const
export type HospiteringListTab = (typeof hospiteringListTabs)[number]
export const defaultHospiteringListTab: HospiteringListTab = 'kommende'

export const hospiteringListSteps = [
  'planned',
  'observed',
  'closed',
  'cancelled',
] as const
export type HospiteringListStep = (typeof hospiteringListSteps)[number]

const tabSteps: Readonly<
  Record<HospiteringListTab, readonly HospiteringListStep[]>
> = {
  kommende: ['planned', 'observed'],
  tidligere: ['closed', 'cancelled'],
}

const tabStages: Readonly<Record<HospiteringListTab, readonly CaseStage[]>> = {
  kommende: ['new', 'in_progress'],
  tidligere: ['closed', 'cancelled'],
}

export function hospiteringListStepsOf(
  tab: HospiteringListTab,
): readonly HospiteringListStep[] {
  return tabSteps[tab]
}

// Whether the viewer gets "Lærer" (AC-8): the faglig leder and the deputy leads. The server
// ignores the filter for anyone else.
export function filtersByTeacher(role: MemberRole): boolean {
  return role === 'faglig_leder' || role === 'deputy_lead'
}

// The filters as the URL and the server function take them. Every field falls back to its
// default on a value it does not know. "Lærer" is a member id; whether it is one the list offers
// is checked at the edge.
export const hospiteringListFilters = z.object({
  tab: z.enum(hospiteringListTabs).catch(defaultHospiteringListTab),
  status: z.enum(hospiteringListSteps).optional().catch(undefined),
  category: z.enum(hospiteringCategories).optional().catch(undefined),
  teacher: z.uuid().optional().catch(undefined),
})

export type HospiteringListFilters = z.output<typeof hospiteringListFilters>

// A status holds only within its own tab, as on "Møter".
export function hospiteringListStatus(
  filters: Pick<HospiteringListFilters, 'tab' | 'status'>,
): HospiteringListStep | undefined {
  return filters.status !== undefined &&
    tabSteps[filters.tab].includes(filters.status)
    ? filters.status
    : undefined
}

// The filters as `listCases` runs them: the tab's stages, the status as the step, "Hva slags",
// and "Lærer" as the observed, only for a leader, with the tab's date order.
export function hospiteringCaseListFilters(
  filters: HospiteringListFilters,
  viewer: { readonly role: MemberRole },
): {
  readonly filters: CaseListFilters
  readonly direction: 'asc' | 'desc'
} {
  const teacher = filtersByTeacher(viewer.role) ? filters.teacher : undefined
  return {
    filters: {
      status: 'all',
      stages: tabStages[filters.tab],
      step: hospiteringListStatus(filters),
      severity: [],
      category: filters.category,
      personAs:
        teacher === undefined
          ? undefined
          : { memberId: teacher, roles: ['observed'] },
    },
    direction: filters.tab === 'kommende' ? 'asc' : 'desc',
  }
}

// One row of "Hospitering" (AC-8): the date, "Hva slags", "Observert", "Observatør", "Klasse" and
// "Status". The names only for a viewer in `peopleReaders`; a name none reads "Navn fjernet".
export type HospiteringListRow = {
  readonly reference: string
  readonly dueOn: string | undefined
  readonly category: string | undefined
  readonly classLabel: string | undefined
  readonly stage: CaseStage
  readonly step: string
  readonly people:
    | {
        readonly observed: readonly (string | undefined)[]
        readonly observers: readonly (string | undefined)[]
      }
    | undefined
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

function idsAs(listed: ListedCase, role: string): readonly string[] {
  return [
    ...new Set(
      listed.people.filter((p) => p.role === role).map((p) => p.memberId),
    ),
  ]
}

// `names` holds the names the edge read for the page's people.
export function hospiteringListRow(
  actor: AccessActor,
  input: {
    readonly listed: ListedCase
    readonly names: ReadonlyMap<string, string | undefined>
  },
  types: CaseTypeRegistry = caseTypes,
): HospiteringListRow {
  const { listed } = input
  const def = caseTypeOf(listed.type, types)
  const readsPeople = inAudience(actor, targetOf(listed), def.peopleReaders)
  const names = (role: string) =>
    idsAs(listed, role).map((id) => input.names.get(id))
  return {
    reference: caseReference(listed.type, listed.number, types),
    dueOn: listed.dueOn,
    category: listed.category,
    classLabel: listed.classLabel,
    stage: listed.stage,
    step: listed.step,
    people: readsPeople
      ? { observed: names('observed'), observers: names('observer') }
      : undefined,
  }
}

// The observed and observer ids of a page, so the edge reads their names in one query.
export function hospiteringPeopleIds(
  listed: readonly ListedCase[],
): readonly string[] {
  return [
    ...new Set(
      listed.flatMap((l) =>
        l.people
          .filter((p) => p.role === 'observed' || p.role === 'observer')
          .map((p) => p.memberId),
      ),
    ),
  ]
}
