import { err, ok, type Result } from '@gront-lys/core/result'
import { type MemberRole, memberTransition } from '@gront-lys/core/tenancy'
import { and, eq, gt, isNotNull, sql } from 'drizzle-orm'
import type { AccountEventInput } from './auth.ts'
import type { Db } from './client.ts'
import { lockLeaderContext, memberColumns } from './member.ts'
import { recordMemberEvent } from './people-admin.ts'
import {
  accountEvent,
  authCredential,
  member,
  memberInvite,
  school,
  user,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The invite page's persistence (spec 0008, AC-10 to AC-13), on the app role. The link is
// matched by the SHA-256 of its token only; the raw token never reaches the database.

export type InviteLookup = {
  readonly schoolId: string
  readonly memberId: string
  readonly userId: string
  readonly expiresAt: Date
}

// A hint only (`member_invite_lookup`, SECURITY DEFINER): the school and account a link belongs
// to, before any context exists. The accept checks everything again under the school lock.
export async function findInviteByToken(
  db: Db,
  input: { readonly tokenHash: string },
): Promise<InviteLookup | undefined> {
  const { rows } = await db.execute<{
    school_id: string
    member_id: string
    user_id: string | null
    expires_at: Date | string | null
  }>(
    sql`select school_id, member_id, user_id, expires_at from member_invite_lookup(${input.tokenHash})`,
  )
  const row = rows[0]
  if (!row?.user_id || !row.expires_at) return undefined
  return {
    schoolId: row.school_id,
    memberId: row.member_id,
    userId: row.user_id,
    expiresAt: new Date(row.expires_at),
  }
}

class Refused<E> extends Error {
  constructor(readonly refusal: { readonly ok: false; readonly error: E }) {
    super('refused')
  }
}

// Like `withSchool`, but the context comes straight from the lookup, without `schoolAccess`:
// an invited member has no access yet (spec 0008). Read write in a paused school too. A refusal
// the callback returns rolls the whole transaction back. Only `inviteHandler` calls it.
export async function withInvite<T, E>(
  db: Db,
  input: { readonly schoolId: string; readonly userId: string },
  fn: (tx: Tx) => Promise<Result<T, E>>,
): Promise<Result<T, E>> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.user_id', ${input.userId}, true), set_config('app.school_id', ${input.schoolId}, true), set_config('app.actor', '', true)`,
      )
      const result = await fn(tx)
      if (!result.ok) throw new Refused(result)
      return result
    })
  } catch (error) {
    if (error instanceof Refused) return error.refusal as Result<T, E>
    throw error
  }
}

export type InviteView = {
  readonly schoolName: string
  readonly email: string
  // The role the invite names (spec 0010, AC-8).
  readonly role: MemberRole
  // No `credential` row with a password yet: the page asks for one (AC-11).
  readonly needsPassword: boolean
}

// What the invite page shows, read inside `withInvite`; nothing for a link into a closed school.
export async function readInviteView(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly userId: string
    readonly memberId: string
  },
): Promise<InviteView | undefined> {
  const [found] = await tx
    .select({ schoolName: school.displayName, status: school.status })
    .from(school)
    .where(eq(school.id, input.schoolId))
  const [account] = await tx
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, input.userId))
  const [invited] = await tx
    .select({ role: member.role })
    .from(member)
    .where(eq(member.id, input.memberId))
  // A closed school refuses the accept (`lockLeaderContext`), so the page says so up front
  // instead of reading as ready (issue 161).
  if (!found || found.status === 'closed' || !account || !invited) {
    return undefined
  }
  return {
    schoolName: found.schoolName,
    email: account.email,
    role: invited.role,
    needsPassword: !(await hasPassword(tx, input.userId)),
  }
}

async function hasPassword(tx: Tx, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: authCredential.id })
    .from(authCredential)
    .where(
      and(
        eq(authCredential.userId, userId),
        eq(authCredential.providerId, 'credential'),
        isNotNull(authCredential.password),
      ),
    )
    .limit(1)
  return row !== undefined
}

// Accepts a link inside `withInvite` (AC-11, AC-13): the school lock, then the link deleted (zero
// rows means not valid), the member checked again and moved `invited` → `active`, the address
// marked verified when the link came by email (spec 0009), the password stored when one came
// with it (never over an existing one), `invite_accepted` (spec 0010), and the account events. Any refusal rolls everything
// back.
export async function acceptInvite(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly userId: string
    readonly tokenHash: string
    readonly now: Date
    // Only for an account without a password (AC-11); the signed in path passes none (AC-12).
    readonly passwordHash: string | undefined
    readonly facts: Pick<AccountEventInput, 'ipAddress' | 'userAgent'>
  },
): Promise<Result<{ readonly slug: string }, 'invalid'>> {
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return err('invalid')
  const [link] = await tx
    .delete(memberInvite)
    .where(
      and(
        eq(memberInvite.schoolId, input.schoolId),
        eq(memberInvite.tokenHash, input.tokenHash),
        gt(memberInvite.expiresAt, input.now),
      ),
    )
    .returning({
      memberId: memberInvite.memberId,
      deliveryId: memberInvite.deliveryId,
    })
  if (!link) return err('invalid')
  const [row] = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      userId: member.userId,
      invitedByMemberId: member.invitedByMemberId,
      deactivatedAt: member.deactivatedAt,
      anonymisedAt: member.anonymisedAt,
    })
    .from(member)
    .where(eq(member.id, link.memberId))
  if (!row || row.userId !== input.userId) return err('invalid')
  const change = memberTransition(
    {
      id: row.id,
      role: row.role,
      status: row.status,
      userId: row.userId ?? undefined,
      invitedByMemberId: row.invitedByMemberId ?? undefined,
      deactivatedAt: row.deactivatedAt ?? undefined,
      anonymisedAt: row.anonymisedAt ?? undefined,
    },
    { kind: 'accept' },
    leaders.value,
  )
  if (!change.ok) return err('invalid')

  if (input.passwordHash !== undefined) {
    // A password that appeared since the page was read wins; this link is then not valid.
    if (await hasPassword(tx, input.userId)) return err('invalid')
    const stored = await tx
      .insert(authCredential)
      .values({
        userId: input.userId,
        accountId: input.userId,
        providerId: 'credential',
        password: input.passwordHash,
      })
      .onConflictDoNothing()
      .returning({ id: authCredential.id })
    if (stored.length === 0) return err('invalid')
  }

  await tx
    .update(member)
    .set(memberColumns(change.value))
    .where(eq(member.id, row.id))
  // The invitee is both actor and member (spec 0010, AC-8, AC-15).
  await recordMemberEvent(tx, {
    schoolId: input.schoolId,
    actorMemberId: row.id,
    memberId: row.id,
    kind: 'invite_accepted',
  })
  // Only an email carried this token, so accepting it proves the mailbox (spec 0009, AC-15). A
  // copied link proves nothing, and an account already verified stays so.
  if (link.deliveryId !== null) {
    await tx
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, input.userId))
  }
  const kinds =
    input.passwordHash !== undefined
      ? (['invite_accepted', 'password_set'] as const)
      : (['invite_accepted'] as const)
  await tx.insert(accountEvent).values(
    kinds.map((kind) => ({
      userId: input.userId,
      kind,
      ipAddress: input.facts.ipAddress ?? null,
      userAgent: input.facts.userAgent ?? null,
    })),
  )
  const [opened] = await tx
    .select({ slug: school.slug })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!opened) return err('invalid')
  return ok({ slug: opened.slug })
}
