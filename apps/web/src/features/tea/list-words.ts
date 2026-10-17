import {
  type CaseListStatus,
  defaultCaseListStatus,
  type TeaListFilters,
  teaListFilters,
} from '@gront-lys/core/cases'

// The URL of "TEA-avvik" (spec 0021, AC-10), with spec 0018's rules: a default is left out, so
// the plain list has a plain URL, and an unknown value falls back to its default, never an error.
// `status` and `category` as on the deviation list; `laerer`, `oppdaget_fra` and `oppdaget_til`
// for the leader filters. The URL holds a member id and dates, never an elevnummer.
export type TeaListSearch = {
  readonly status?: CaseListStatus
  readonly category?: string
  readonly laerer?: string
  readonly oppdaget_fra?: string
  readonly oppdaget_til?: string
}

export function teaListFiltersOf(raw: Record<string, unknown>): TeaListFilters {
  return teaListFilters.parse({
    status: raw.status,
    category: raw.category,
    teacher: raw.laerer,
    foundFrom: raw.oppdaget_fra,
    foundThrough: raw.oppdaget_til,
  })
}

export function teaListSearchOf(filters: TeaListFilters): TeaListSearch {
  return {
    status:
      filters.status === defaultCaseListStatus ? undefined : filters.status,
    category: filters.category,
    laerer: filters.teacher,
    oppdaget_fra: filters.foundFrom,
    oppdaget_til: filters.foundThrough,
  }
}

export function teaListSearch(raw: Record<string, unknown>): TeaListSearch {
  return teaListSearchOf(teaListFiltersOf(raw))
}
