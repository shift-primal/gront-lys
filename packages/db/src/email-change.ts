import {
  type EmailLinkOutcome,
  emailChangeLinkMs,
  emailChangeStart,
  emailLinkStep,
} from '@gront-lys/core/auth'
import { err, ok, type Result } from '@gront-lys/core/result'
import { and, eq, gt, like, ne, sql } from 'drizzle-orm'
import {
  forgetTrustedBrowsers,
  type RequestFacts,
  recordAccountEvents,
} from './auth.ts'
import type { Db } from './client.ts'
import { mapConstraintError } from './errors.ts'
import { inviteTokenHash } from './invite-token.ts'
import { queueEmail } from './jobs.ts'
import { emailChange, session, user, verification } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Changing the sign in email (spec 0014, AC-10), on the app role. One live row per account; its
// link's token is stored only as a SHA-256, and a new request or a used link replaces it, so only
// the newest link works. Opening a link never makes a session.

export function emailChangeLink(baseURL: string, token: string): string {
  return `${baseURL}/bekreft-epost?token=${encodeURIComponent(token)}`
}

// The account's current sign in address, for its own /konto.
export async function accountEmail(
  db: Db | Tx,
  input: { readonly userId: string },
): Promise<string | undefined> {
  const [row] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, input.userId))
  return row?.email
}

export type PendingEmailChange = { readonly newEmail: string }

// The live change for /konto ("Venter på bekreftelse fra …").
export async function pendingEmailChange(
  db: Db | Tx,
  input: { readonly userId: string; readonly now: Date },
): Promise<PendingEmailChange | undefined> {
  const [row] = await db
    .select({ newEmail: emailChange.newEmail })
    .from(emailChange)
    .where(
      and(
        eq(emailChange.userId, input.userId),
        gt(emailChange.expiresAt, input.now),
      ),
    )
  return row
}

// Starts a change, replacing any earlier one: the approval to the current address when it is
// verified, else the confirmation straight to the new one. A taken address answers the same as
// a free one; the last link checks it.
export async function requestEmailChange(
  tx: Tx,
  input: {
    readonly userId: string
    readonly newEmail: string
    readonly token: string
    readonly deliveryId: string
    readonly baseURL: string
    readonly now: Date
    readonly sessionId: string
    readonly facts: RequestFacts
  },
): Promise<Result<{ readonly sentTo: 'current' | 'new' }, 'same_email'>> {
  const [account] = await tx
    .select({ email: user.email, verified: user.emailVerified })
    .from(user)
    .where(eq(user.id, input.userId))
  if (!account) throw new Error('signed in account has no user row')
  const start = emailChangeStart({
    currentEmail: account.email,
    currentVerified: account.verified,
    newEmail: input.newEmail,
  })
  if (!start.ok) return start
  const { step } = start.value
  const row = {
    newEmail: input.newEmail,
    step,
    tokenHash: inviteTokenHash(input.token),
    expiresAt: new Date(input.now.getTime() + emailChangeLinkMs),
    createdAt: input.now,
  }
  await tx
    .insert(emailChange)
    .values({ userId: input.userId, ...row })
    .onConflictDoUpdate({ target: emailChange.userId, set: row })
  await queueEmail(tx, {
    deliveryId: input.deliveryId,
    to: step === 'approve_old' ? account.email : input.newEmail,
    template:
      step === 'approve_old' ? 'email_change_approve' : 'email_change_confirm',
    fields: { link: emailChangeLink(input.baseURL, input.token) },
    userId: input.userId,
  })
  await recordAccountEvents(tx, [
    {
      userId: input.userId,
      kind: 'email_change_requested',
      sessionId: input.sessionId,
      ...input.facts,
    },
  ])
  return ok({ sentTo: step === 'approve_old' ? 'current' : 'new' })
}

// "Avbryt": the pending change and its link are gone.
export async function cancelEmailChange(
  db: Db | Tx,
  input: { readonly userId: string },
): Promise<boolean> {
  const gone = await db
    .delete(emailChange)
    .where(eq(emailChange.userId, input.userId))
    .returning({ userId: emailChange.userId })
  return gone.length > 0
}

// Opens a link (`/bekreft-epost`). The old address's approval sends a new link to the new
// address; the new address's confirmation changes the email, marks it verified, deletes the
// account's reset tokens, ends every other session (all but `keepSessionId`, when the browser
// opening the link is signed in to this account) and forgets its remembered browsers. A new
// address already in use answers `email_taken` and changes nothing.
export async function useEmailChangeLink(
  db: Db,
  input: {
    readonly token: string
    readonly nextToken: string
    readonly deliveryId: string
    readonly baseURL: string
    readonly now: Date
    readonly keepSessionId?: string
    readonly facts: RequestFacts
  },
): Promise<Result<EmailLinkOutcome, 'invalid_link' | 'email_taken'>> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(emailChange)
      .where(eq(emailChange.tokenHash, inviteTokenHash(input.token)))
      .for('update')
    if (!row) return err('invalid_link')
    const step = emailLinkStep({
      step: row.step,
      expiresAt: row.expiresAt,
      now: input.now,
    })
    if (!step.ok) return step

    if (step.value.next === 'check_new') {
      await tx
        .update(emailChange)
        .set({
          step: 'confirm_new',
          tokenHash: inviteTokenHash(input.nextToken),
          expiresAt: new Date(input.now.getTime() + emailChangeLinkMs),
        })
        .where(eq(emailChange.userId, row.userId))
      await queueEmail(tx, {
        deliveryId: input.deliveryId,
        to: row.newEmail,
        template: 'email_change_confirm',
        fields: { link: emailChangeLink(input.baseURL, input.nextToken) },
        userId: row.userId,
      })
      return ok(step.value)
    }

    const [taken] = await tx
      .select({ id: user.id })
      .from(user)
      .where(
        and(
          sql`lower(${user.email}) = ${row.newEmail}`,
          ne(user.id, row.userId),
        ),
      )
    if (taken) return err('email_taken')
    // A savepoint: a unique violation aborts only it, so the transaction can still answer
    // `email_taken` instead of failing on its next statement.
    try {
      await tx.transaction(async (sp) => {
        await sp
          .update(user)
          .set({ email: row.newEmail, emailVerified: true })
          .where(eq(user.id, row.userId))
      })
    } catch (error) {
      // Another account took the address between the check and the write.
      if (mapConstraintError(error).constraint !== 'user_email_lower_unique') {
        throw error
      }
      return err('email_taken')
    }
    await tx.delete(emailChange).where(eq(emailChange.userId, row.userId))
    await tx
      .delete(verification)
      .where(
        and(
          like(verification.identifier, 'reset-password:%'),
          eq(verification.value, row.userId),
        ),
      )
    await tx
      .delete(session)
      .where(
        input.keepSessionId
          ? and(
              eq(session.userId, row.userId),
              ne(session.id, input.keepSessionId),
            )
          : eq(session.userId, row.userId),
      )
    await forgetTrustedBrowsers(tx, { userId: row.userId })
    await recordAccountEvents(tx, [
      { userId: row.userId, kind: 'email_changed', ...input.facts },
    ])
    return ok(step.value)
  })
}
