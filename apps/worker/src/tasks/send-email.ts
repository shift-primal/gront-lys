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
import type { JobHelpers, Task } from 'graphile-worker'
import {
  type EmailTransport,
  RejectedSendError,
  type SendResult,
} from '../email/transport.ts'

// A Sentry event with ids and codes as tags, never an address (AC-5, AC-8).
export type ReportEmail = (event: {
  readonly level: 'error' | 'warning'
  readonly message: string
  readonly tags: Readonly<Record<string, string>>
}) => void

type Deps = {
  readonly transport: EmailTransport
  readonly appUrl: string
  readonly platform: Db
  readonly log: Pick<Logger, 'info' | 'warn'>
  readonly report: ReportEmail
  readonly now?: () => Date
}

// `send_email` (spec 0009). A malformed payload or a failed send throws, and Graphile tries
// again, 8 attempts in all, about half an hour (`app_queue_send_email` sets the cap). Any error
// on the last attempt ends the row `attempts_exhausted` and reports it, so no row stays `queued`.
// A job whose row is no longer `queued`, or is gone, completes without sending. A link that does
// not point at the app's own origin is refused at once (`link_refused`), so a job queued by
// anyone else can never send phishing mail from the app's domain. The row is written from the
// transport's answer on the platform role; logs carry the delivery id and the template only,
// never the address or a token.
export function sendEmailTask(deps: Deps): Task {
  const origin = new URL(deps.appUrl).origin
  return async (raw, helpers) => {
    const parsed = sendEmailPayloadSchema.safeParse(raw)
    if (!parsed.success) throw new Error('send_email: payload is not valid')
    const payload = parsed.data
    const ids = { deliveryId: payload.deliveryId, template: payload.template }
    // Taken once per attempt.
    const now = (deps.now ?? (() => new Date()))()
    const fail = (
      reason:
        | 'transport_disabled'
        | 'invite_superseded'
        | 'provider_rejected'
        | 'attempts_exhausted'
        | 'link_refused',
    ) =>
      markFailed(deps.platform, { deliveryId: payload.deliveryId, now, reason })
    const failLoudly = async (
      reason: 'provider_rejected' | 'attempts_exhausted' | 'link_refused',
      error: unknown,
    ) => {
      await fail(reason)
      deps.log.warn(
        { event: 'email_failed', ...ids, reason, code: codeOf(error) },
        'email could not be sent',
      )
      deps.report({
        level: 'error',
        message: 'email could not be sent',
        tags: { ...ids, reason, code: codeOf(error) },
      })
    }

    try {
      await attempt()
    } catch (error) {
      // Before the last attempt Graphile tries again; on it, the row ends instead of staying
      // `queued` with no one told.
      if (!lastAttempt(helpers)) throw error
      await failLoudly('attempts_exhausted', error)
    }

    async function attempt() {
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
      // Final, never retried: no later attempt makes the link any safer.
      if (new URL(link).origin !== origin) {
        await failLoudly('link_refused', { code: 'link_off_origin' })
        return
      }

      const rendered = await renderEmail(payload, { link })
      let result: SendResult
      try {
        result = await deps.transport.send({
          ...ids,
          to: payload.to,
          ...rendered,
        })
      } catch (error) {
        // A refusal is final; anything else is tried again, until the last attempt.
        if (!(error instanceof RejectedSendError)) throw error
        await failLoudly('provider_rejected', error)
        return
      }
      await saveSent(result)
    }

    // The email has gone, so this never throws: a retry would send it again (and for an invite
    // kill the first link). A row left `queued` here is moved on by Mailjet's own events.
    async function saveSent(result: SendResult) {
      let changed = false
      for (let tries = 1; ; tries++) {
        try {
          changed = await markSent(deps.platform, {
            deliveryId: payload.deliveryId,
            now,
            providerMessageId: result.providerMessageId,
          })
          break
        } catch (error) {
          if (tries < saveSentTries) {
            await sleep(saveSentPauseMs * tries)
            continue
          }
          deps.log.warn(
            { event: 'email_sent_not_saved', ...ids, code: codeOf(error) },
            'email sent, but its row could not be marked sent',
          )
          deps.report({
            level: 'warning',
            message: 'email sent, but its row could not be marked sent',
            tags: { ...ids, code: codeOf(error) },
          })
          return
        }
      }
      // An event got there first; it outranks our own write (spec 0009, AC-4).
      if (!changed) {
        deps.log.info(
          { event: 'email_row_moved_on', ...ids },
          'email row moved on before the send was saved',
        )
      }
    }
  }
}

const saveSentTries = 3
const saveSentPauseMs = 500
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

// The link the email carries. A reset and an email change bring their own; the two factor notice
// points at sign in, the code step lock alert at forgot password, and a new case notice at the
// case. For an invite the worker makes the token
// now (AC-13): it is stored as a hash on the invite still waiting for this delivery, and the raw
// token lives only in this attempt's memory. Each attempt makes a new one, so only the last
// email sent works. Undefined when the invite no longer waits for this delivery.
async function linkFor(
  payload: SendEmailPayload,
  deps: Deps,
  now: Date,
): Promise<string | undefined> {
  if (
    payload.template === 'password_reset' ||
    payload.template === 'email_change_approve' ||
    payload.template === 'email_change_confirm'
  ) {
    return payload.fields.link
  }
  if (payload.template === 'two_factor_reset') {
    return new URL('/logg-inn', deps.appUrl).toString()
  }
  if (payload.template === 'code_step_locked') {
    return new URL('/glemt-passord', deps.appUrl).toString()
  }
  // The case under Saker (spec 0037, AC-6), from the typed slug and reference.
  if (payload.template === 'new_case') {
    const { slug, reference } = payload.fields
    const path = `/s/${encodeURIComponent(slug)}/saker/${encodeURIComponent(reference)}`
    return new URL(path, deps.appUrl).toString()
  }
  const token = newInviteToken()
  const issued = await issueInviteForEmail(deps.platform, {
    deliveryId: payload.deliveryId,
    tokenHash: inviteTokenHash(token),
    expiresAt: inviteExpiresAt(now),
  })
  return issued ? inviteLink(deps.appUrl, token) : undefined
}

// Graphile counts the running attempt; the cap of 8 is set in `app_queue_send_email`.
function lastAttempt(helpers: JobHelpers): boolean {
  return helpers.job.attempts >= helpers.job.max_attempts
}

// Our own errors carry codes; anything else is named by its class only, never its message.
function codeOf(error: unknown): string {
  if (error instanceof RejectedSendError) return error.codes.join(',')
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code
  }
  return error instanceof Error ? error.name : 'unknown'
}
