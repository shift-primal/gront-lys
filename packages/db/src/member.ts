import { err, ok, type Result } from '@gront-lys/core/result'
import type { LeaderContext, MemberChange } from '@gront-lys/core/tenancy'
import { and, eq, inArray } from 'drizzle-orm'
import { member, school } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// MemberChange uses `undefined` for "set to null"; Drizzle's `.set()` would skip it instead.
export function memberColumns(
  change: MemberChange,
): Partial<typeof member.$inferInsert> {
  return Object.fromEntries(
    Object.entries(change).map(([key, value]) => [key, value ?? null]),
  )
}

// Run before any change that involves a faglig leder, inside withSchool (app role) or on the
// platform connection. Locking the school row serialises leader changes even when no leader
// exists yet. A closed school gives no row under the open school rule, so `not_found`, never an
// empty read that looks like "no leader, no invite".
export async function lockLeaderContext(
  tx: Tx,
  input: { schoolId: string; now: Date },
): Promise<Result<LeaderContext, 'not_found'>> {
  const locked = await tx
    .select({ id: school.id })
    .from(school)
    .where(eq(school.id, input.schoolId))
    .for('no key update')
  if (locked.length === 0) return err('not_found')
  const leaders = await tx
    .select({ id: member.id, status: member.status })
    .from(member)
    .where(
      and(
        eq(member.schoolId, input.schoolId),
        eq(member.role, 'faglig_leder'),
        inArray(member.status, ['active', 'invited']),
      ),
    )
  const active = leaders.filter((l) => l.status === 'active')
  return ok({
    now: input.now,
    activeFagligLeders: active.length,
    activeLeaderId: active[0]?.id,
    pendingLeaderInviteId: leaders.find((l) => l.status === 'invited')?.id,
  })
}
