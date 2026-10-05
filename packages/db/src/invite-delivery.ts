import { type SQL, sql } from 'drizzle-orm'
import { memberInvite } from './schema/index.ts'

// How an invite reaches the person (spec 0009, AC-12; spec 0010, AC-5): a link to copy, or an
// email the worker sends. The server function makes the token or the delivery id, and for an
// email a throwaway hash that keeps a new invite live until the worker sets the real one. Shared
// by the admin's leader invite and the faglig leder's people page.
export type InviteDelivery =
  | { readonly kind: 'link'; readonly tokenHash: string }
  | {
      readonly kind: 'email'
      readonly deliveryId: string
      readonly placeholderHash: string
    }

// The `member_invite` columns a delivery writes. A link replaces the token and clears the
// delivery. An email names its delivery and keeps a live token as it is, so a link the person
// already has works until the worker replaces it (spec 0009, AC-12); only an invite with no live
// token gets the throwaway hash and a fresh expiry.
export function inviteDeliveryColumns(
  delivery: InviteDelivery,
  expiresAt: Date,
): {
  readonly tokenHash: string | SQL
  readonly expiresAt: Date | SQL
  readonly deliveryId: string | null
} {
  if (delivery.kind === 'link') {
    return { tokenHash: delivery.tokenHash, expiresAt, deliveryId: null }
  }
  return {
    tokenHash: sql`coalesce(${memberInvite.tokenHash}, ${delivery.placeholderHash})`,
    expiresAt: sql`case when ${memberInvite.tokenHash} is null then ${expiresAt.toISOString()}::timestamptz else ${memberInvite.expiresAt} end`,
    deliveryId: delivery.deliveryId,
  }
}
