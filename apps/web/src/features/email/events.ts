import { createHash, timingSafeEqual } from 'node:crypto'
import type { Logger } from '@gront-lys/config/logger'
import {
  type DeliveryEvent,
  type DeliveryStatus,
  type EmailTemplate,
  parseMailjetEvent,
} from '@gront-lys/core/email'
import type { Result } from '@gront-lys/core/result'

// `POST /api/email/events` (spec 0009, AC-6): Mailjet's event callback. Mailjet signs nothing,
// so it calls with basic auth `mailjet:<MAILJET_WEBHOOK_SECRET>`, checked in constant time
// before the body is read. Each event is handled on its own; a refusal is a data reason and
// still answers 200, while a db failure answers 500 so Mailjet sends the batch again (applying
// it twice is harmless). Events carry the address, so nothing from the body is ever logged:
// only delivery ids, kinds and codes (AC-8).

export const maxEventsBytes = 256 * 1024

export type ApplyEvent = (input: {
  readonly event: DeliveryEvent
  readonly now: Date
}) => Promise<
  Result<
    { readonly template: EmailTemplate; readonly status: DeliveryStatus },
    'unknown_id' | 'unknown_move' | 'id_mismatch'
  >
>

export type EmailEventsDeps = {
  // Unset: the route is not there (404).
  readonly secret: string | undefined
  readonly apply: ApplyEvent
  readonly log: Pick<Logger, 'info' | 'warn' | 'error'>
  // A Sentry message with ids and codes as tags, never an address.
  readonly report: (event: {
    readonly level: 'warning'
    readonly message: string
    readonly tags: Readonly<Record<string, string>>
  }) => void
  readonly reportError: (error: unknown) => void
  readonly now?: () => Date
}

export async function handleMailjetEvents(
  request: Request,
  deps: EmailEventsDeps,
): Promise<Response> {
  if (deps.secret === undefined) return new Response(null, { status: 404 })
  if (!authorized(request.headers.get('authorization'), deps.secret)) {
    return new Response(null, {
      status: 401,
      headers: { 'www-authenticate': 'Basic realm="mailjet"' },
    })
  }
  try {
    const body = await readBody(request, maxEventsBytes)
    if (body === undefined) return new Response(null, { status: 413 })
    const now = (deps.now ?? (() => new Date()))()
    const counts = await handleBody(body, now, deps)
    deps.log.info({ event: 'email_events', ...counts }, 'email events handled')
    return new Response(null, { status: 200 })
  } catch (error) {
    deps.log.error({ event: 'email_events_failed' }, 'email_events_failed')
    deps.reportError(error)
    return new Response(null, { status: 500 })
  }
}

type Counts = {
  applied: number
  refused: number
  ignored: number
  malformed: number
}

async function handleBody(
  body: string,
  now: Date,
  deps: EmailEventsDeps,
): Promise<Counts> {
  const counts: Counts = { applied: 0, refused: 0, ignored: 0, malformed: 0 }
  const parsed = parseJson(body)
  const raws = parsed.ok
    ? Array.isArray(parsed.value)
      ? parsed.value
      : [parsed.value]
    : []
  if (!parsed.ok) counts.malformed += 1

  for (const raw of raws) {
    const read = parseMailjetEvent(raw)
    if (!read.ok) {
      if (read.error === 'malformed') {
        counts.malformed += 1
      } else {
        counts.refused += 1
        deps.log.info(
          { event: 'email_event_refused', reason: read.error },
          'email event refused',
        )
      }
      continue
    }
    if (read.value.kind === 'ignored') {
      counts.ignored += 1
      continue
    }
    const event = read.value.event
    const ids = { deliveryId: event.deliveryId, kind: event.kind }
    const applied = await deps.apply({ event, now })
    if (!applied.ok) {
      counts.refused += 1
      deps.log.info(
        { event: 'email_event_refused', ...ids, reason: applied.error },
        'email event refused',
      )
      continue
    }
    counts.applied += 1
    if (event.kind === 'spam') {
      deps.log.warn(
        {
          event: 'email_complained',
          deliveryId: event.deliveryId,
          template: applied.value.template,
        },
        'email marked as spam',
      )
      deps.report({
        level: 'warning',
        message: 'email marked as spam',
        tags: {
          deliveryId: event.deliveryId,
          template: applied.value.template,
        },
      })
    }
  }

  if (counts.malformed > 0) {
    deps.log.warn(
      { event: 'email_event_malformed', count: counts.malformed },
      'malformed email events',
    )
    deps.report({
      level: 'warning',
      message: 'malformed email events',
      tags: { count: String(counts.malformed) },
    })
  }
  return counts
}

// Both sides hashed first, so the compare takes the same time whatever the lengths.
function authorized(header: string | null, secret: string): boolean {
  const expected = `Basic ${Buffer.from(`mailjet:${secret}`).toString('base64')}`
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(header ?? ''), digest(expected))
}

// The body as text, or undefined once it passes `limit` bytes (it stops reading there).
async function readBody(
  request: Request,
  limit: number,
): Promise<string | undefined> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) {
    return undefined
  }
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return undefined
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

// Mailjet's `MessageID` is a JSON number past 2^53, which a plain `JSON.parse` rounds. The
// reviver hands it on as its own digits (JSON.parse source text access, Node 21 and later), so
// it still matches the `provider_message_id` the worker stored exactly.
type Reviver = (
  key: string,
  value: unknown,
  context?: { readonly source?: string },
) => unknown

const keepMessageIdExact: Reviver = (key, value, context) =>
  key === 'MessageID' &&
  typeof value === 'number' &&
  context?.source !== undefined
    ? context.source
    : value

function parseJson(
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    return {
      ok: true,
      value: JSON.parse(
        text,
        keepMessageIdExact as Parameters<typeof JSON.parse>[1],
      ),
    }
  } catch {
    return { ok: false }
  }
}
