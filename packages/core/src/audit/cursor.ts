import { type AuditSource, auditSources } from './values.ts'

// Where a page starts (spec 0016, Feature design). `at` is the database's own text for
// `created_at` in UTC with microseconds, so no row repeats or goes missing between pages, which a
// JS `Date` (milliseconds) would allow.
export type AuditCursor = {
  readonly direction: 'older' | 'newer'
  readonly at: string
  readonly source: AuditSource
  readonly id: string
}

// The `at` text the query projects: `to_char(… at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.
export const auditAtPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/

const directions = { o: 'older', n: 'newer' } as const
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// Plain text in the URL ("o_2026-10-18T21:06:13.148123Z_m_<uuid>"): it carries no personal data.
export function encodeAuditCursor(cursor: AuditCursor): string {
  const direction = cursor.direction === 'older' ? 'o' : 'n'
  return `${direction}_${cursor.at}_${cursor.source}_${cursor.id}`
}

// Anything that is not a cursor this app made comes back as none, so a hand edited URL shows the
// first page (AC-4: a malformed value is ignored, never an error page).
export function decodeAuditCursor(text: string): AuditCursor | undefined {
  const [direction, at, source, id, ...rest] = text.split('_')
  if (rest.length > 0 || !direction || !at || !source || !id) return undefined
  if (direction !== 'o' && direction !== 'n') return undefined
  if (!auditAtPattern.test(at) || Number.isNaN(Date.parse(at))) return undefined
  if (!(auditSources as readonly string[]).includes(source)) return undefined
  if (!uuidPattern.test(id)) return undefined
  return {
    direction: directions[direction],
    at,
    source: source as AuditSource,
    id,
  }
}

// Where the next page of the account's own events starts (spec 0016, AC-11): the last row's `at`,
// as the database's UTC text with microseconds, and its id.
export type AccountEventCursor = {
  readonly at: string
  readonly id: string
}

export function encodeAccountEventCursor(cursor: AccountEventCursor): string {
  return `${cursor.at}_${cursor.id}`
}

export function decodeAccountEventCursor(
  text: string,
): AccountEventCursor | undefined {
  const [at, id, ...rest] = text.split('_')
  if (rest.length > 0 || !at || !id) return undefined
  if (!auditAtPattern.test(at) || Number.isNaN(Date.parse(at))) return undefined
  if (!uuidPattern.test(id)) return undefined
  return { at, id }
}
