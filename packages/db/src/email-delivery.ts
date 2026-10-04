import type { DeliveryFailReason, DeliveryStatus } from '@gront-lys/core/email'
import { and, eq, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { emailDelivery } from './schema/index.ts'

// The worker's side of `email_delivery` (spec 0009), on the platform role. `now` always comes
// from the edge, never `now()` in SQL. Each move starts from `queued` only, so an event that got
// there first is never overwritten; the caller learns whether its update changed the row.

type Platform = Pick<Db, 'select' | 'update' | 'execute'>

// The row's status, or undefined when the row is gone (deleted after 90 days, or its account).
export async function readDeliveryStatus(
  platform: Platform,
  input: { readonly deliveryId: string },
): Promise<DeliveryStatus | undefined> {
  const [row] = await platform
    .select({ status: emailDelivery.status })
    .from(emailDelivery)
    .where(eq(emailDelivery.id, input.deliveryId))
  return row?.status
}

// `queued` → `sent` (AC-4, AC-7): the outbox wrote it, or Mailjet took it.
export async function markSent(
  platform: Platform,
  input: {
    readonly deliveryId: string
    readonly now: Date
    readonly providerMessageId?: string
  },
): Promise<boolean> {
  const updated = await platform
    .update(emailDelivery)
    .set({
      status: 'sent',
      sentAt: input.now,
      updatedAt: input.now,
      providerMessageId: input.providerMessageId ?? null,
    })
    .where(
      and(
        eq(emailDelivery.id, input.deliveryId),
        eq(emailDelivery.status, 'queued'),
      ),
    )
    .returning({ id: emailDelivery.id })
  return updated.length > 0
}

// `queued` → `failed` with its reason (AC-5, AC-7, AC-13).
export async function markFailed(
  platform: Platform,
  input: {
    readonly deliveryId: string
    readonly now: Date
    readonly reason: DeliveryFailReason
  },
): Promise<boolean> {
  const updated = await platform
    .update(emailDelivery)
    .set({ status: 'failed', failReason: input.reason, updatedAt: input.now })
    .where(
      and(
        eq(emailDelivery.id, input.deliveryId),
        eq(emailDelivery.status, 'queued'),
      ),
    )
    .returning({ id: emailDelivery.id })
  return updated.length > 0
}

// Sets an emailed invite's token right before sending (AC-13), through
// `member_invite_issue_for_email`: only on the invite still waiting for this delivery, with a
// live token, a member still `invited`, in a school that is not closed. False means an admin
// action or an accept took the invite over, so this email must not go out.
export async function issueInviteForEmail(
  platform: Platform,
  input: {
    readonly deliveryId: string
    readonly tokenHash: string
    readonly expiresAt: Date
  },
): Promise<boolean> {
  const { rows } = await platform.execute<{ issued: boolean }>(
    sql`select member_invite_issue_for_email(${input.deliveryId}::uuid, ${input.tokenHash}, ${input.expiresAt.toISOString()}::timestamptz) as issued`,
  )
  return rows[0]?.issued === true
}
