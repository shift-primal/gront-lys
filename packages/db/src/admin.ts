import { err, ok, type Result } from '@gront-lys/core/result'
import { eq, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { recordPlatformEvent } from './provisioning.ts'
import {
  accountEvent,
  authCredential,
  session,
  systemAdmin,
  user,
} from './schema/index.ts'

// `pnpm admin:create` (spec 0008, AC-1), on the owner connection: only the owner writes
// `system_admin`. Finds the account by email or creates it, sets its password the way
// `auth:set-password` does (ending every session), adds the admin row and records
// `password_set` and `admin_created`, all in one transaction.

export type AdminAccount =
  | { readonly kind: 'new' }
  | { readonly kind: 'existing'; readonly isAdmin: boolean }

export async function findAdminAccount(
  owner: Db,
  input: { readonly email: string },
): Promise<AdminAccount> {
  const [row] = await owner
    .select({ id: user.id, admin: systemAdmin.userId })
    .from(user)
    .leftJoin(systemAdmin, eq(systemAdmin.userId, user.id))
    .where(sql`lower(${user.email}) = lower(${input.email.trim()})`)
  if (!row) return { kind: 'new' }
  return { kind: 'existing', isAdmin: row.admin !== null }
}

export async function createSystemAdmin(
  owner: Db,
  input: {
    readonly email: string
    // Asked only for a new account.
    readonly name: string | undefined
    readonly hash: string
  },
): Promise<
  Result<
    {
      readonly userId: string
      readonly created: boolean
      readonly endedSessions: number
    },
    'already_admin' | 'name_required'
  >
> {
  const email = input.email.trim()
  return owner.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: user.id, admin: systemAdmin.userId })
      .from(user)
      .leftJoin(systemAdmin, eq(systemAdmin.userId, user.id))
      .where(sql`lower(${user.email}) = lower(${email})`)
      .for('update', { of: user })
    if (found?.admin) return err('already_admin')
    let userId = found?.id
    if (!userId) {
      if (!input.name) return err('name_required')
      const [created] = await tx
        .insert(user)
        .values({ name: input.name, email: email.toLowerCase() })
        .returning({ id: user.id })
      if (!created) throw new Error('user insert returned no id')
      userId = created.id
    }
    await tx
      .insert(authCredential)
      .values({
        userId,
        accountId: userId,
        providerId: 'credential',
        password: input.hash,
      })
      .onConflictDoUpdate({
        target: [authCredential.providerId, authCredential.accountId],
        set: { password: input.hash, updatedAt: sql`now()` },
      })
    const ended = await tx
      .delete(session)
      .where(eq(session.userId, userId))
      .returning({ id: session.id })
    await tx.insert(systemAdmin).values({ userId })
    await tx.insert(accountEvent).values({ userId, kind: 'password_set' })
    await recordPlatformEvent(tx, {
      actorUserId: userId,
      kind: 'admin_created',
    })
    return ok({ userId, created: !found, endedSessions: ended.length })
  })
}
