import { type AuditFilter, auditFilterSchema } from '@gront-lys/core/audit'

// The log's URL (spec 0016, AC-1, AC-4): `person`, `omrade`, `fra` and `til` for the filters,
// `innsyn=vis` to show the reads among the changes, and `side` for the page. An empty filter is
// left out, so the plain log has a plain URL, and a malformed value is dropped, never an error
// page. The URL holds a member id and dates only.
export type AuditSearch = {
  readonly person?: string
  readonly omrade?: string
  readonly fra?: string
  readonly til?: string
  readonly innsyn?: 'vis'
  readonly side?: string
}

export function auditFilterOf(raw: Record<string, unknown>): AuditFilter {
  return auditFilterSchema.parse({
    person: raw.person,
    area: raw.omrade,
    from: raw.fra,
    to: raw.til,
    reads: raw.innsyn === 'vis' ? true : undefined,
    cursor: raw.side,
  })
}

export function auditSearchOf(filter: AuditFilter): AuditSearch {
  return {
    person: filter.person,
    omrade: filter.area,
    fra: filter.from,
    til: filter.to,
    innsyn: filter.reads ? 'vis' : undefined,
    side: filter.cursor,
  }
}

export function auditSearch(raw: Record<string, unknown>): AuditSearch {
  return auditSearchOf(auditFilterOf(raw))
}
