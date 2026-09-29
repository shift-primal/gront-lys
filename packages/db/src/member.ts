import type { MemberChange } from '@gront-lys/core/tenancy'
import type { member } from './schema/index.ts'

// MemberChange uses `undefined` for "set to null"; Drizzle's `.set()` would skip it instead.
export function memberColumns(
  change: MemberChange,
): Partial<typeof member.$inferInsert> {
  return Object.fromEntries(
    Object.entries(change).map(([key, value]) => [key, value ?? null]),
  )
}
