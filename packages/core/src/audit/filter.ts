import { z } from 'zod'
import { addDays, osloMidnight } from '../oslo.ts'
import type { Result } from '../result.ts'
import {
  type AuditSource,
  auditAreaSchema,
  auditSources,
  sourcesOf,
} from './values.ts'

// The log's filters as the URL and the server function take them (spec 0016, AC-4). Each field is
// dropped on its own when it is malformed, so a hand edited URL shows the log, never an error page.
export const auditFilterSchema = z.object({
  // "Person": the actor or the person acted on; whether it is one of the school's members is
  // checked at the edge.
  person: z.uuid().optional().catch(undefined),
  // "Område": one log, or every log when absent.
  area: auditAreaSchema.optional().catch(undefined),
  // "Fra" and "Til": Europe/Oslo days, both included.
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  // "Vis innsyn": the reads (who opened the school, the log or a card) among the changes. Left out
  // by default, so the changes an inspector asks about come first; "Innsyn og tilgang" shows them
  // anyway.
  reads: z.boolean().optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
})

export type AuditFilter = z.output<typeof auditFilterSchema>

// True when any filter narrows the log (the cursor is paging, not a filter).
export function isFiltered(filter: AuditFilter): boolean {
  return (
    filter.person !== undefined ||
    filter.area !== undefined ||
    filter.from !== undefined ||
    filter.to !== undefined
  )
}

// The log as it first opens, unpaged, unfiltered and without the reads shown: the only read that
// records `audit_log_viewed`, so paging, filtering and "Vis innsyn" record nothing more (spec
// 0016, AC-6).
export function isFirstOpen(filter: AuditFilter): boolean {
  return (
    filter.cursor === undefined && !isFiltered(filter) && filter.reads !== true
  )
}

// "Fra" and "Til" as a half open range of instants: from the start of Oslo's "Fra" day to the start
// of the day after "Til", so a 23 or 25 hour day comes out right. "Til" before "Fra" is refused.
export function auditRange(
  filter: Pick<AuditFilter, 'from' | 'to'>,
): Result<{ readonly fromAt?: Date; readonly toAt?: Date }, 'range_reversed'> {
  if (filter.from && filter.to && filter.to < filter.from) {
    return { ok: false, error: 'range_reversed' }
  }
  return {
    ok: true,
    value: {
      fromAt: filter.from ? osloMidnight(filter.from) : undefined,
      toAt: filter.to ? osloMidnight(addDays(filter.to, 1)) : undefined,
    },
  }
}

// The logs a page reads: the chosen area's, or every log, the reads only when asked for or when
// a person is chosen (who opened their card is what one asks about a person).
export function logSources(
  filter: Pick<AuditFilter, 'area' | 'reads' | 'person'>,
): readonly AuditSource[] {
  if (filter.area !== undefined) return sourcesOf(filter.area)
  return filter.reads === true || filter.person !== undefined
    ? auditSources
    : auditSources.filter((s) => s !== readSource)
}

// `audit_event`, the reads nothing else records (values.ts).
const readSource: AuditSource = 'a'
