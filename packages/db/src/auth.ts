import type {
  AccountEventKind,
  SignInFailedReason,
  ThrottleCount,
} from '@gront-lys/core/auth'
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  like,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import type { Db } from './client.ts'
import {
  accountEvent,
  authCredential,
  memberInvite,
  rateLimit,
  session,
  user,
  verification,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

export type AccountEventInput = {
  readonly userId: string
  readonly kind: AccountEventKind
  readonly reason?: SignInFailedReason
  readonly sessionId?: string
  readonly ipAddress?: string
  readonly userAgent?: string
}

// Append only (spec 0006, AC-11). No RETURNING: the app role reads only its own account's
// rows, and a hook writes before any context is set.
export async function recordAccountEvents(
  db: Db,
  events: readonly AccountEventInput[],
): Promise<void> {
  if (events.length === 0) return
  await db.insert(accountEvent).values(
    events.map((e) => ({
      userId: e.userId,
      kind: e.kind,
      reason: e.reason ?? null,
      sessionId: e.sessionId ?? null,
      ipAddress: e.ipAddress ?? null,
      userAgent: e.userAgent ?? null,
    })),
  )
}

// Emails are matched without regard to case, as Better Auth does at sign in.
export async function findUserIdByEmail(
  db: Db,
  email: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = lower(${email.trim()})`)
    .limit(1)
  return row?.id
}

// Counts one attempt on a throttle key in one atomic statement, before the password is checked,
// so parallel requests cannot slip past (spec 0006, throttle mechanics). `last_request` is the
// window start: a later attempt never moves it, and a new window starts at count 1. Inside a
// transaction the count commits with it, or not at all (spec 0010, AC-16).
export async function countThrottle(
  db: Db | Tx,
  input: {
    readonly key: string
    readonly windowMs: number
    readonly now: number
  },
): Promise<ThrottleCount> {
  const over = sql`${input.now}::bigint - ${rateLimit.lastRequest} >= ${input.windowMs}::bigint`
  const [row] = await db
    .insert(rateLimit)
    .values({ key: input.key, count: 1, lastRequest: input.now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${over} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${over} then ${input.now}::bigint else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count, windowStart: rateLimit.lastRequest })
  if (!row) throw new Error('throttle count returned no row')
  return row
}

// The count a key already holds, without counting an attempt. The leader's reset button reads
// the person's own reset count this way (spec 0010, AC-12), since Better Auth's own hook counts
// it when the reset actually goes.
export async function readThrottle(
  db: Db | Tx,
  key: string,
): Promise<ThrottleCount | undefined> {
  const [row] = await db
    .select({ count: rateLimit.count, windowStart: rateLimit.lastRequest })
    .from(rateLimit)
    .where(eq(rateLimit.key, key))
  return row
}

export async function clearThrottle(
  db: Db,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return
  await db.delete(rateLimit).where(inArray(rateLimit.key, [...keys]))
}

// Earlier reset tokens of the account go before a new one is made (AC-7). One statement keyed
// on the email, so a known and an unknown address cost the same and the timing tells nothing.
export async function deleteResetTokensForEmail(
  db: Db,
  email: string,
): Promise<void> {
  await db
    .delete(verification)
    .where(
      and(
        like(verification.identifier, 'reset-password:%'),
        sql`${verification.value} in (select ${user.id}::text from ${user} where lower(${user.email}) = lower(${email.trim()}))`,
      ),
    )
}

export type AccountSession = {
  readonly id: string
  readonly ipAddress: string | undefined
  readonly userAgent: string | undefined
  readonly createdAt: Date
  readonly lastActiveAt: Date
}

// The account's sessions that have not expired, last active first (AC-10). Never the token.
export async function listAccountSessions(
  tx: Tx,
  input: { readonly userId: string; readonly now: Date },
): Promise<AccountSession[]> {
  const rows = await tx
    .select({
      id: session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      lastActiveAt: session.updatedAt,
    })
    .from(session)
    .where(
      and(eq(session.userId, input.userId), gt(session.expiresAt, input.now)),
    )
    .orderBy(desc(session.updatedAt), desc(session.createdAt))
  return rows.map((r) => ({
    ...r,
    ipAddress: r.ipAddress ?? undefined,
    userAgent: r.userAgent ?? undefined,
  }))
}

// Ends the account's own sessions, never the current one, and records one `session_revoked`
// each (AC-10, AC-11). `only` narrows it to one session; without it, every other session ends.
// Runs in the caller's account transaction (`accountHandler`).
export async function endAccountSessions(
  tx: Tx,
  input: {
    readonly userId: string
    readonly currentSessionId: string
    readonly only?: string
    readonly ipAddress?: string
    readonly userAgent?: string
  },
): Promise<string[]> {
  const ended = await tx
    .delete(session)
    .where(
      and(
        eq(session.userId, input.userId),
        ne(session.id, input.currentSessionId),
        input.only ? eq(session.id, input.only) : undefined,
      ),
    )
    .returning({ id: session.id })
  if (ended.length > 0) {
    await tx.insert(accountEvent).values(
      ended.map((s) => ({
        userId: input.userId,
        kind: 'session_revoked' as const,
        sessionId: s.id,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      })),
    )
  }
  return ended.map((s) => s.id)
}

export type AuthCleanupCounts = {
  readonly sessions: number
  readonly verifications: number
  readonly rateLimits: number
  readonly eventsCleared: number
  readonly eventsDeleted: number
  readonly invitesCleared: number
}

const day = 24 * 60 * 60 * 1000

// The daily `auth_cleanup` (spec 0006, AC-12), measured from `now` at job start. Sessions,
// reset tokens and rate limit rows go on the app connection; `account_event` is the platform
// role's, which alone may clear IP and browser and delete old rows. Invite links that expired
// more than 30 days ago lose their hash and expiry on the platform role too (spec 0008); the
// row and its email stay for a re invite. A second run finds nothing.
export async function cleanupAuth(input: {
  readonly app: Db
  readonly platform: Db
  readonly now: Date
}): Promise<AuthCleanupCounts> {
  const { app, platform, now } = input
  const sessions = await app
    .delete(session)
    .where(lt(session.expiresAt, now))
    .returning({ id: session.id })
  const verifications = await app
    .delete(verification)
    .where(lt(verification.expiresAt, now))
    .returning({ id: verification.id })
  const rateLimits = await app
    .delete(rateLimit)
    .where(lt(rateLimit.lastRequest, now.getTime() - day))
    .returning({ id: rateLimit.id })
  const cleared = await platform
    .update(accountEvent)
    .set({ ipAddress: null, userAgent: null })
    .where(
      and(
        lt(accountEvent.at, sql`${now}::timestamptz - interval '90 days'`),
        or(
          isNotNull(accountEvent.ipAddress),
          isNotNull(accountEvent.userAgent),
        ),
      ),
    )
    .returning({ id: accountEvent.id })
  const deleted = await platform
    .delete(accountEvent)
    .where(lt(accountEvent.at, sql`${now}::timestamptz - interval '5 years'`))
    .returning({ id: accountEvent.id })
  // The platform policy hides links of closed schools and of schools with an active leader;
  // those can never be accepted, and the closed school purge removes them.
  // The delivery goes with the token: an email can no longer replace a link that is gone.
  const invites = await platform
    .update(memberInvite)
    .set({ tokenHash: null, expiresAt: null, deliveryId: null })
    .where(
      lt(memberInvite.expiresAt, sql`${now}::timestamptz - interval '30 days'`),
    )
    .returning({ id: memberInvite.id })
  return {
    sessions: sessions.length,
    verifications: verifications.length,
    rateLimits: rateLimits.length,
    eventsCleared: cleared.length,
    eventsDeleted: deleted.length,
    invitesCleared: invites.length,
  }
}

// A completed password reset proves the mailbox, so the address counts as verified from then on
// (spec 0010, AC-12).
export async function markEmailVerified(db: Db, userId: string): Promise<void> {
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, userId))
}

// Spec 0006, AC-9 (admin-create and `setPassword`): creates or replaces the account's `credential`
// row, ends every session of the account, and records `password_set`, in one transaction.
// Returns how many sessions ended.

export async function replacePassword(
  db: Db,
  input: { readonly userId: string; readonly hash: string },
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx
      .insert(authCredential)
      .values({
        userId: input.userId,
        accountId: input.userId,
        providerId: 'credential',
        password: input.hash,
      })
      .onConflictDoUpdate({
        target: [authCredential.providerId, authCredential.accountId],
        set: { password: input.hash, updatedAt: sql`now()` },
      })
    const ended = await tx
      .delete(session)
      .where(eq(session.userId, input.userId))
      .returning({ id: session.id })
    await tx
      .insert(accountEvent)
      .values({ userId: input.userId, kind: 'password_set' })
    return ended.length
  })
}

export type AccountSecurityFacts = {
  readonly isSystemAdmin: boolean
  readonly leaderSchoolCount: number
  readonly twoFactorEnabled: boolean
}

// What the two factor rule needs about the signed in account (spec 0014, AC-4). Runs inside
// `withAccount` or `withSchool`: the admin row and the leader count come from a definer function
// that reads only the context's own account, since RLS hides other schools' members.
export async function accountSecurityFacts(
  tx: Tx,
  input: { readonly userId: string },
): Promise<AccountSecurityFacts> {
  const result = await tx.execute<{
    is_system_admin: boolean
    leader_school_count: number
    two_factor_enabled: boolean | null
  }>(
    sql`select s.is_system_admin, s.leader_school_count,
          (select two_factor_enabled from "user" where id = ${input.userId}) as two_factor_enabled
        from app_my_account_security() s`,
  )
  const row = result.rows[0]
  return {
    isSystemAdmin: row?.is_system_admin ?? false,
    leaderSchoolCount: row?.leader_school_count ?? 0,
    twoFactorEnabled: row?.two_factor_enabled ?? false,
  }
}

// The same flag on the platform role, for the admin area: a system admin always needs it.
export async function twoFactorEnabled(
  platform: Pick<Tx, 'select'>,
  input: { readonly userId: string },
): Promise<boolean> {
  const [row] = await platform
    .select({ on: user.twoFactorEnabled })
    .from(user)
    .where(eq(user.id, input.userId))
  return row?.on ?? false
}

// A completed sign in or step up confirms the session (spec 0014, AC-7).
export async function confirmSession(
  db: Db,
  input: { readonly sessionId: string; readonly at: Date },
): Promise<void> {
  await db
    .update(session)
    .set({ confirmedAt: input.at })
    .where(eq(session.id, input.sessionId))
}

export async function sessionConfirmedAt(
  db: Db,
  input: { readonly sessionId: string },
): Promise<Date | undefined> {
  const [row] = await db
    .select({ at: session.confirmedAt })
    .from(session)
    .where(eq(session.id, input.sessionId))
  return row?.at ?? undefined
}
