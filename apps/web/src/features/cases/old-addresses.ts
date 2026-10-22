import {
  type SakerKind,
  type SakerStatus,
  sakerFilters,
} from '@gront-lys/core/cases'
import { type SplitSearch, sakerSearch } from './split-search'

// The old lists' search params as Saker's (spec 0032, AC-23): their statuses to Åpne, Lukket or
// Alle, every "me" filter (Gjelder, Ansvarlig, Til kontroll) to Ansvarlig Meg, the class kept and
// "Tidligere" to Lukket. Their other filters (severity, category, teacher, dates) are dropped.
export function oldListSearch(
  type: SakerKind,
  raw: Record<string, unknown>,
): SplitSearch {
  const status: SakerStatus | undefined =
    raw.fane === 'tidligere'
      ? 'closed'
      : raw.status === 'closed' || raw.status === 'cancelled'
        ? 'closed'
        : raw.status === 'all'
          ? 'all'
          : undefined
  const me =
    raw.involving === 'meg' || raw.ansvarlig === 'meg' || raw.kontroll === 'meg'
  return sakerSearch(
    sakerFilters.parse({
      type,
      status,
      owner: me ? 'me' : undefined,
      class: raw.class ?? raw.klasse,
    }),
  )
}

// A create form's prefill params that still hold on its new address (`fra`, `vedtak`, `laerer`).
export function keptParams(
  raw: Record<string, unknown>,
  keys: readonly ('fra' | 'vedtak' | 'laerer')[],
): Record<string, string> {
  return Object.fromEntries(
    keys.flatMap((key) =>
      typeof raw[key] === 'string' ? [[key, raw[key] as string]] : [],
    ),
  )
}
