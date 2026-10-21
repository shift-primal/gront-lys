import {
  defaultHospiteringListTab,
  type HospiteringListFilters,
  type HospiteringListStep,
  type HospiteringListTab,
  hospiteringListFilters,
  hospiteringListStatus,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'

// The words and the URL of "Hospitering" (spec 0026, AC-8). Every default is left out of the
// URL, so the plain list is a plain /hospitering.

export const hospiteringTabWords: Readonly<
  Record<HospiteringListTab, () => string>
> = {
  kommende: () => m.meetings_upcoming(),
  tidligere: () => m.meetings_past(),
}

// The URL's names: `fane` and `laerer` as Norwegian words, `status` and `category` as on the
// other lists.
export type HospiteringListSearch = {
  readonly fane?: HospiteringListTab
  readonly status?: HospiteringListStep
  readonly category?: string
  // A member id, the observed teacher.
  readonly laerer?: string
}

// Unknown values fall back to their default, never an error.
export function hospiteringFiltersOf(
  raw: Record<string, unknown>,
): HospiteringListFilters {
  return hospiteringListFilters.parse({
    tab: raw.fane,
    status: raw.status,
    category: raw.category,
    teacher: raw.laerer,
  })
}

// The URL of a set of filters. A status outside its tab is left out, since it would hide every row.
export function hospiteringSearchOf(
  filters: HospiteringListFilters,
): HospiteringListSearch {
  return {
    fane: filters.tab === defaultHospiteringListTab ? undefined : filters.tab,
    status: hospiteringListStatus(filters),
    category: filters.category,
    laerer: filters.teacher,
  }
}

export function hospiteringListSearch(
  raw: Record<string, unknown>,
): HospiteringListSearch {
  return hospiteringSearchOf(hospiteringFiltersOf(raw))
}

// Whether "Hva slags", "Lærer" and "Status" are all at their default.
export function hospiteringFiltersPlain(
  filters: HospiteringListFilters,
): boolean {
  return (
    hospiteringListStatus(filters) === undefined &&
    filters.teacher === undefined &&
    filters.category === undefined
  )
}
