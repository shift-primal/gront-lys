import { z } from 'zod'
import { err, ok, type Result } from '../result.ts'
import type { DeliveryFailReason, DeliveryStatus } from './values.ts'

// Mailjet's events and the moves they make on `email_delivery` (spec 0009, AC-6). Pure: the
// route parses the body and takes `now`, the db reads and writes the row.

// One event we act on, in our own words.
export type DeliveryEvent = {
  readonly deliveryId: string
  // Mailjet's `MessageID` as exact digits; undefined when the event has none.
  readonly messageId?: string
  readonly at: Date
} & (
  | { readonly kind: 'sent' }
  | {
      readonly kind: 'bounce'
      readonly hard: boolean
      readonly problem?: string
    }
  | { readonly kind: 'blocked'; readonly problem?: string }
  | { readonly kind: 'spam' }
)

export type DeliveryEventKind = DeliveryEvent['kind']

// `open`, `click` and `unsub` tell us nothing about delivery.
const ignoredKinds: readonly string[] = ['open', 'click', 'unsub']

// Large message ids pass the JSON number's own digits as text (the route keeps them exact); a
// number is taken only while it is still exact.
const messageId = z.union([
  z.string().regex(/^\d{1,30}$/),
  z
    .number()
    .refine((n) => Number.isSafeInteger(n) && n >= 0)
    .transform(String),
])

// Mailjet's code words, never its diagnostic text (`comment` and `smtp_reply` are not read).
const code = z.string().trim().max(100).optional().catch(undefined)

const mailjetEvent = z.object({
  event: z.enum(['sent', 'bounce', 'blocked', 'spam']),
  time: z.number().int().positive(),
  CustomID: z.string(),
  MessageID: messageId.optional(),
  hard_bounce: z.unknown().optional(),
  error_related_to: code,
  error: code,
})

export type ParsedEvent =
  | { readonly kind: 'event'; readonly event: DeliveryEvent }
  | { readonly kind: 'ignored' }

// One Mailjet event (an element of the posted array) as a `DeliveryEvent`. `malformed` is a
// shape we do not know; `unknown_id` is a well formed event that is not one of ours (no
// delivery id in `CustomID`, for example a message sent from Mailjet's own dashboard).
export function parseMailjetEvent(
  raw: unknown,
): Result<ParsedEvent, 'malformed' | 'unknown_id'> {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'event' in raw &&
    typeof raw.event === 'string' &&
    ignoredKinds.includes(raw.event)
  ) {
    return ok({ kind: 'ignored' })
  }
  const parsed = mailjetEvent.safeParse(raw)
  if (!parsed.success) return err('malformed')
  const e = parsed.data
  const id = z.uuid().safeParse(e.CustomID)
  if (!id.success) return err('unknown_id')
  const base = {
    deliveryId: id.data.toLowerCase(),
    ...(e.MessageID === undefined ? {} : { messageId: e.MessageID }),
    at: new Date(e.time * 1000),
  }
  const problem = problemOf(e.error_related_to, e.error)
  switch (e.event) {
    case 'sent':
    case 'spam':
      return ok({ kind: 'event', event: { ...base, kind: e.event } })
    case 'bounce':
      return ok({
        kind: 'event',
        event: {
          ...base,
          kind: 'bounce',
          hard: e.hard_bounce === true,
          problem,
        },
      })
    case 'blocked':
      return ok({ kind: 'event', event: { ...base, kind: 'blocked', problem } })
  }
}

// `<error_related_to>:<error>`, or just the one that is there (`preblocked`).
function problemOf(
  related: string | undefined,
  error: string | undefined,
): string | undefined {
  const parts = [related, error].filter((p): p is string => Boolean(p))
  if (parts.length === 2 && parts[0] === parts[1]) return parts[0]
  return parts.length > 0 ? parts.join(':') : undefined
}

// The row as the event finds it.
export type DeliveryRow = {
  readonly status: DeliveryStatus
  readonly providerMessageId?: string
  readonly sentAt?: Date
}

// What one move writes, all in the same update. A field left out is not touched.
export type DeliveryChange = {
  readonly status: Extract<
    DeliveryStatus,
    'delivered' | 'bounced' | 'complained'
  >
  readonly sentAt: Date
  readonly updatedAt: Date
  readonly providerMessageId?: string
  readonly deliveredAt?: Date
  readonly bounceHard?: boolean | null
  readonly problem?: string | null
  readonly failReason?: DeliveryFailReason | null
}

// The allowed moves (spec 0009, *State transitions*). A provider event outranks our own
// `failed`: it proves Mailjet took the message. Nothing ever leaves `bounced` or `complained`.
const moves: Readonly<
  Record<
    DeliveryEventKind,
    {
      readonly to: DeliveryChange['status']
      readonly from: readonly DeliveryStatus[]
    }
  >
> = {
  sent: { to: 'delivered', from: ['queued', 'sent', 'failed'] },
  bounce: { to: 'bounced', from: ['queued', 'sent', 'delivered', 'failed'] },
  blocked: { to: 'bounced', from: ['queued', 'sent', 'delivered', 'failed'] },
  spam: { to: 'complained', from: ['queued', 'sent', 'delivered', 'failed'] },
}

// Whether `event` moves `row`, and what it writes. The ids must agree: an event carrying a
// `MessageID` matches only a row with no provider id yet or the same one, so the events of a
// second message from a double send never touch the first one's row.
export function applyDeliveryEvent(
  row: DeliveryRow,
  event: DeliveryEvent,
  now: Date,
): Result<DeliveryChange, 'unknown_move' | 'id_mismatch'> {
  if (
    event.messageId !== undefined &&
    row.providerMessageId !== undefined &&
    row.providerMessageId !== event.messageId
  ) {
    return err('id_mismatch')
  }
  const move = moves[event.kind]
  if (!move.from.includes(row.status)) return err('unknown_move')
  return ok({
    status: move.to,
    sentAt: row.sentAt ?? event.at,
    updatedAt: now,
    ...(row.providerMessageId === undefined && event.messageId !== undefined
      ? { providerMessageId: event.messageId }
      : {}),
    ...(row.status === 'failed' ? { failReason: null } : {}),
    ...detail(event),
  })
}

function detail(event: DeliveryEvent): Partial<DeliveryChange> {
  switch (event.kind) {
    case 'sent':
      return { deliveredAt: event.at }
    case 'bounce':
      return { bounceHard: event.hard, problem: event.problem ?? null }
    case 'blocked':
      return { bounceHard: null, problem: event.problem ?? null }
    case 'spam':
      return {}
  }
}
