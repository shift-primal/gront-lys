import {
  type CaseListFilters,
  type CaseListSeverity,
  type CaseListStatus,
  type CaseStage,
  caseListFiltersFor,
  type caseListMe,
  caseListNone,
  defaultCaseListStatus,
  defaultFollowUpListDue,
  deviation,
  type FollowUpListDue,
  type FollowUpListFilters,
  type FollowUpListPresetKey,
  type FollowUpListStatus,
  followUpListController,
  followUpListFilters,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { severityLabel } from './labels'

// The words and the URL of the deviation list (spec 0018, AC-13, AC-14).

export const statusFilterWords: Readonly<Record<CaseListStatus, () => string>> =
  {
    open: () => m.deviations_status_open(),
    new: () => m.deviations_status_new(),
    in_progress: () => m.deviations_status_in_progress(),
    closed: () => m.deviations_status_closed(),
    cancelled: () => m.deviations_status_cancelled(),
    all: () => m.deviations_status_all(),
  }

export function severityFilterWord(severity: CaseListSeverity): string {
  return severity === caseListNone ? m.severity_none() : severityLabel(severity)
}

// The status column shows the step; its tone follows the stage, with words beside it.
export const stageTones: Readonly<Record<CaseStage, BadgeTone>> = {
  new: 'info',
  in_progress: 'neutral',
  closed: 'ok',
  cancelled: 'neutral',
}

// "Alder": Europe/Oslo calendar days since the case was reported.
export function ageText(days: number): string {
  if (days === 0) return m.deviations_age_today()
  if (days === 1) return m.deviations_age_one()
  return m.deviations_age_many({ count: days })
}

export function nameText(name: string | undefined): string {
  return name ?? m.deviations_name_removed()
}

// The filters as the URL holds them: a default is left out, so the plain list has a plain URL.
export type DeviationListSearch = {
  readonly status?: CaseListStatus
  readonly severity?: readonly CaseListSeverity[]
  readonly class?: string
  readonly category?: string
}

const filterSchema = caseListFiltersFor(deviation.categories)

// Unknown values fall back to their default, never an error (AC-14).
export function filtersOf(raw: Record<string, unknown>): CaseListFilters {
  return filterSchema.parse({
    status: raw.status,
    severity: raw.severity,
    classCode: raw.class,
    category: raw.category,
  })
}

export function searchOf(filters: CaseListFilters): DeviationListSearch {
  return {
    status:
      filters.status === defaultCaseListStatus ? undefined : filters.status,
    severity: filters.severity.length > 0 ? filters.severity : undefined,
    class: filters.classCode,
    category: filters.category,
  }
}

export function deviationListSearch(
  raw: Record<string, unknown>,
): DeviationListSearch {
  return searchOf(filtersOf(raw))
}

// The follow up list (spec 0019, AC-12): the words of its filters and presets, and its URL. Every
// default is left out of the URL, "Gjelder" included: the server then takes the viewer's default.
export const followUpStatusWords: Readonly<
  Record<FollowUpListStatus, () => string>
> = {
  open: () => m.follow_ups_status_open(),
  new: () => m.follow_ups_status_new(),
  in_progress: () => m.follow_ups_status_in_progress(),
  for_control: () => m.follow_ups_status_for_control(),
  closed: () => m.follow_ups_status_closed(),
  cancelled: () => m.follow_ups_status_cancelled(),
  all: () => m.follow_ups_status_all(),
}

export const followUpDueWords: Readonly<Record<FollowUpListDue, () => string>> =
  {
    overdue: () => m.follow_ups_due_overdue(),
    week: () => m.follow_ups_due_week(),
    all: () => m.follow_ups_due_all(),
  }

export const followUpPresetWords: Readonly<
  Record<FollowUpListPresetKey, () => string>
> = {
  overdue: () => m.follow_ups_preset_overdue(),
  mine: () => m.follow_ups_preset_mine(),
  control: () => m.follow_ups_preset_control(),
}

// The URL's names: `ansvarlig`, `frist` and `kontroll` as the spec writes them, `status`,
// `involving` and `category` as before and as on the deviation list.
export type FollowUpListSearch = {
  readonly status?: FollowUpListStatus
  readonly involving?: FollowUpListFilters['involving']
  readonly ansvarlig?: string
  readonly kontroll?: typeof caseListMe
  readonly frist?: FollowUpListDue
  readonly category?: string
}

// Unknown values fall back to their default, never an error (AC-12).
export function followUpFiltersOf(
  raw: Record<string, unknown>,
): FollowUpListFilters {
  return followUpListFilters.parse({
    status: raw.status,
    involving: raw.involving,
    owner: raw.ansvarlig,
    controller: raw.kontroll,
    due: raw.frist,
    category: raw.category,
  })
}

// The URL of a set of filters. A "Gjelder" equal to the viewer's default is left out, so a plain
// /tiltak is each viewer's own default.
export function followUpSearchOf(
  filters: FollowUpListFilters,
  defaultInvolving?: FollowUpListFilters['involving'],
): FollowUpListSearch {
  return {
    status:
      filters.status === defaultCaseListStatus ? undefined : filters.status,
    involving:
      filters.involving === defaultInvolving ? undefined : filters.involving,
    ansvarlig: filters.owner,
    kontroll: followUpListController(filters),
    frist: filters.due === defaultFollowUpListDue ? undefined : filters.due,
    category: filters.category,
  }
}

export function followUpListSearch(
  raw: Record<string, unknown>,
): FollowUpListSearch {
  return followUpSearchOf(followUpFiltersOf(raw))
}
