import {
  applyDeliveryEvent,
  type DeliveryEvent,
  type DeliveryFailReason,
  type DeliveryStatus,
  type EmailTemplate,
} from '@gront-lys/core/email'
import { err, ok, type Result } from '@gront-lys/core/result'
import { and, eq, lt, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { emailDelivery } from './schema/index.ts'

// The worker's side of `email_delivery` (spec 0009), on the platform role. `now` always comes
// from the edge, never `now()` in SQL. Each move starts from `queued` only, so an event that got
// there first is never overwritten; the caller learns whether its update changed the row.

type Platform = Pick<Db, 'select' | 'update' | 'execute' | 'delete'>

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

// One Mailjet event on its row (AC-6), on the platform role. The row is locked while core
// decides the move, so two events for one email apply one after the other. A refusal is a
// data reason the route answers 200 to; a db error throws, and Mailjet sends the batch again.
export async function applyEvent(
  platform: Pick<Db, 'transaction'>,
  input: { readonly event: DeliveryEvent; readonly now: Date },
): Promise<
  Result<
    { readonly template: EmailTemplate; readonly status: DeliveryStatus },
    'unknown_id' | 'unknown_move' | 'id_mismatch'
  >
> {
  return platform.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: emailDelivery.status,
        template: emailDelivery.template,
        providerMessageId: emailDelivery.providerMessageId,
        sentAt: emailDelivery.sentAt,
      })
      .from(emailDelivery)
      .where(eq(emailDelivery.id, input.event.deliveryId))
      .for('update')
    if (!row) return err('unknown_id')
    const change = applyDeliveryEvent(
      {
        status: row.status,
        providerMessageId: row.providerMessageId ?? undefined,
        sentAt: row.sentAt ?? undefined,
      },
      input.event,
      input.now,
    )
    if (!change.ok) return change
    await tx
      .update(emailDelivery)
      .set(change.value)
      .where(eq(emailDelivery.id, input.event.deliveryId))
    return ok({ template: row.template, status: change.value.status })
  })
}

// The 90 day retention (AC-8): every row queued more than `keepDays` ago goes, whatever its
// status. Returns how many went.
export async function deleteOldDeliveries(
  platform: Platform,
  input: { readonly now: Date; readonly keepDays: number },
): Promise<number> {
  const cutoff = new Date(input.now.getTime() - input.keepDays * 86_400_000)
  const deleted = await platform
    .delete(emailDelivery)
    .where(lt(emailDelivery.queuedAt, cutoff))
    .returning({ id: emailDelivery.id })
  return deleted.length
}
