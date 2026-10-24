import { addDays, addYears, osloDay } from '../oslo.ts'

// How long the school log keeps an entry (spec 0016, AC-9, amended by issue 194): changes
// (`member_event`, `school_event`, `platform_event`) five years, reads (`audit_event`) one year,
// printouts (the `audit_event` kinds in `printedAuditKinds`, spec 0036 AC-16) five years.
// `prune_audit_log()` holds the same numbers on the database clock.
export const auditRetentionYears = { changes: 5, reads: 1 } as const

// The day an entry is deleted by at the latest (AC-10): its Europe/Oslo day plus its retention,
// plus one day, since the nightly prune may run just before the row turns that old.
export function nextDeletionDay(oldestAt: Date, years: number): string {
  return addDays(addYears(osloDay(oldestAt), years), 1)
}
