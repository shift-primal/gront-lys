import type { Logger } from '@gront-lys/config/logger'
import {
  type Db,
  markFailed,
  markSent,
  readDeliveryStatus,
  sendEmailPayloadSchema,
} from '@gront-lys/db'
import { renderEmail } from '@gront-lys/email'
import type { Task } from 'graphile-worker'
import type { EmailTransport } from '../email/transport.ts'

// `send_email` (spec 0009). A malformed payload or a failed send throws, and Graphile tries
// again, 5 attempts in all (`app_queue_send_email` sets the cap). A job whose row is no longer
// `queued`, or is gone, completes without sending. A link that does not point at the app's own
// origin is refused, so a job queued by anyone else can never send phishing mail from the app's
// domain. The row is written from the transport's answer on the platform role; logs carry the
// delivery id and the template only, never the address.
export function sendEmailTask(deps: {
  readonly transport: EmailTransport
  readonly appUrl: string
  readonly platform: Db
  readonly log: Pick<Logger, 'info'>
  readonly now?: () => Date
}): Task {
  const origin = new URL(deps.appUrl).origin
  return async (raw) => {
    const parsed = sendEmailPayloadSchema.safeParse(raw)
    if (!parsed.success) throw new Error('send_email: payload is not valid')
    const payload = parsed.data
    const ids = { deliveryId: payload.deliveryId, template: payload.template }
    // Taken once per attempt.
    const now = (deps.now ?? (() => new Date()))()

    const status = await readDeliveryStatus(deps.platform, ids)
    if (status !== 'queued') {
      deps.log.info(
        { event: 'email_not_queued', ...ids, status: status ?? 'gone' },
        'email row is not queued, nothing sent',
      )
      return
    }
    if (new URL(payload.fields.link).origin !== origin) {
      throw new Error('send_email: link is not on the app origin')
    }

    const rendered = await renderEmail(payload, { appUrl: deps.appUrl })
    const result = await deps.transport.send({
      ...ids,
      to: payload.to,
      ...rendered,
    })
    const changed =
      result.kind === 'sent'
        ? await markSent(deps.platform, {
            deliveryId: payload.deliveryId,
            now,
            providerMessageId: result.providerMessageId,
          })
        : await markFailed(deps.platform, {
            deliveryId: payload.deliveryId,
            now,
            reason: 'transport_disabled',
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
