import type { Logger } from '@gront-lys/config/logger'
import { inviteExpiresAt } from '@gront-lys/core/tenancy'
import {
  type Db,
  inviteLink,
  inviteTokenHash,
  issueInviteForEmail,
  markFailed,
  markSent,
  newInviteToken,
  readDeliveryStatus,
  type SendEmailPayload,
  sendEmailPayloadSchema,
} from '@gront-lys/db'
import { renderEmail } from '@gront-lys/email'
import type { Task } from 'graphile-worker'
import type { EmailTransport } from '../email/transport.ts'

type Deps = {
  readonly transport: EmailTransport
  readonly appUrl: string
  readonly platform: Db
  readonly log: Pick<Logger, 'info'>
  readonly now?: () => Date
}

// `send_email` (spec 0009). A malformed payload or a failed send throws, and Graphile tries
// again, 5 attempts in all (`app_queue_send_email` sets the cap). A job whose row is no longer
// `queued`, or is gone, completes without sending. A link that does not point at the app's own
// origin is refused, so a job queued by anyone else can never send phishing mail from the app's
// domain. The row is written from the transport's answer on the platform role; logs carry the
// delivery id and the template only, never the address or a token.
export function sendEmailTask(deps: Deps): Task {
  const origin = new URL(deps.appUrl).origin
  return async (raw) => {
    const parsed = sendEmailPayloadSchema.safeParse(raw)
    if (!parsed.success) throw new Error('send_email: payload is not valid')
    const payload = parsed.data
    const ids = { deliveryId: payload.deliveryId, template: payload.template }
    // Taken once per attempt.
    const now = (deps.now ?? (() => new Date()))()
    const fail = (reason: 'transport_disabled' | 'invite_superseded') =>
      markFailed(deps.platform, { deliveryId: payload.deliveryId, now, reason })

    const status = await readDeliveryStatus(deps.platform, ids)
    if (status !== 'queued') {
      deps.log.info(
        { event: 'email_not_queued', ...ids, status: status ?? 'gone' },
        'email row is not queued, nothing sent',
      )
      return
    }
    if (deps.transport.kind === 'disabled') {
      deps.log.info(
        { event: 'email_transport_disabled', deliveryId: payload.deliveryId },
        'email transport disabled',
      )
      await fail('transport_disabled')
      return
    }

    const link = await linkFor(payload, deps, now)
    if (link === undefined) {
      deps.log.info(
        { event: 'email_invite_superseded', ...ids },
        'invite taken over before its email went out, nothing sent',
      )
      await fail('invite_superseded')
      return
    }
    if (new URL(link).origin !== origin) {
      throw new Error('send_email: link is not on the app origin')
    }

    const rendered = await renderEmail(payload, { appUrl: deps.appUrl, link })
    const result = await deps.transport.send({
      ...ids,
      to: payload.to,
      ...rendered,
    })
    const changed = await markSent(deps.platform, {
      deliveryId: payload.deliveryId,
      now,
      providerMessageId: result.providerMessageId,
    })
    // An event got there first; it outranks our own write (spec 0009, AC-4).
    if (!changed) {
      deps.log.info(
        { event: 'email_row_moved_on', ...ids },
        'email row moved on before the send was saved',
      )
    }
  }
}

// The link the email carries. A reset brings its own. For an invite the worker makes the token
// now (AC-13): it is stored as a hash on the invite still waiting for this delivery, and the raw
// token lives only in this attempt's memory. Each attempt makes a new one, so only the last
// email sent works. Undefined when the invite no longer waits for this delivery.
async function linkFor(
  payload: SendEmailPayload,
  deps: Deps,
  now: Date,
): Promise<string | undefined> {
  if (payload.template === 'password_reset') return payload.fields.link
  const token = newInviteToken()
  const issued = await issueInviteForEmail(deps.platform, {
    deliveryId: payload.deliveryId,
    tokenHash: inviteTokenHash(token),
    expiresAt: inviteExpiresAt(now),
  })
  return issued ? inviteLink(deps.appUrl, token) : undefined
}
