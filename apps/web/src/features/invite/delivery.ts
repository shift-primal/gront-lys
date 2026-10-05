import { randomUUID } from 'node:crypto'
import {
  type InviteDelivery,
  inviteLink,
  inviteTokenHash,
  newInviteToken,
} from '@gront-lys/db'

// How an invite is sent (spec 0009, AC-12; spec 0010, AC-5): by email, the main way, or a link to
// copy. Shared by the admin's leader invite and the faglig leder's people page. Server only.
export type DeliveryChoice = 'email' | 'link'

export type DeliveryDeps = {
  readonly baseURL: string
  readonly newToken?: () => string
  readonly newId?: () => string
}

// The token for a copied link, or the delivery id for an email (the worker makes that email's
// token when it sends). An email also gets a throwaway hash that keeps a new invite live until
// then; its token is dropped at once and never shown.
export function planDelivery(
  choice: DeliveryChoice,
  deps: DeliveryDeps,
): { readonly delivery: InviteDelivery; readonly token?: string } {
  const newToken = deps.newToken ?? newInviteToken
  if (choice === 'email') {
    return {
      delivery: {
        kind: 'email',
        deliveryId: (deps.newId ?? randomUUID)(),
        placeholderHash: inviteTokenHash(newInviteToken()),
      },
    }
  }
  const token = newToken()
  return {
    delivery: { kind: 'link', tokenHash: inviteTokenHash(token) },
    token,
  }
}

// The answer once: the link to copy, or where the email went. A raw token is in this answer
// only, for a copied link: never stored, logged or queued.
export function sentAnswer(
  token: string | undefined,
  email: string,
  baseURL: string,
):
  | { readonly kind: 'link'; readonly link: string }
  | { readonly kind: 'emailed'; readonly email: string } {
  return token === undefined
    ? { kind: 'emailed', email }
    : { kind: 'link', link: inviteLink(baseURL, token) }
}
