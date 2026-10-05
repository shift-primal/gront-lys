import { describe, expect, it } from 'vitest'
import {
  applyDeliveryEvent,
  type DeliveryEvent,
  type DeliveryRow,
  type DeliveryStatus,
  deliveryStatuses,
  parseMailjetEvent,
} from '../../src/email/index.ts'

const deliveryId = '0b6f3c1e-8a2d-4f5b-9c7e-1d2a3b4c5d6e'
const now = new Date('2026-10-05T12:00:00Z')
const at = new Date('2026-10-05T11:59:00Z')
const sentAt = new Date('2026-10-05T11:58:00Z')

function event(
  kind: DeliveryEvent['kind'],
  extra: Partial<DeliveryEvent> = {},
): DeliveryEvent {
  const base = { deliveryId, messageId: '19421777835146490', at }
  switch (kind) {
    case 'bounce':
      return {
        ...base,
        kind,
        hard: true,
        problem: 'recipient:user unknown',
        ...extra,
      } as DeliveryEvent
    case 'blocked':
      return { ...base, kind, problem: 'preblocked', ...extra } as DeliveryEvent
    default:
      return { ...base, kind, ...extra } as DeliveryEvent
  }
}

const sentRow: DeliveryRow = {
  status: 'sent',
  providerMessageId: '19421777835146490',
  sentAt,
}

describe('parseMailjetEvent (spec 0009, AC-6)', () => {
  const raw = {
    event: 'sent',
    time: 1_791_201_540,
    MessageID: '19421777835146490',
    CustomID: deliveryId,
    email: 'ola@example.no',
    mj_message_id: '19421777835146490',
  }

  it('reads a sent event, keeping a long MessageID exact as text', () => {
    expect(parseMailjetEvent(raw)).toEqual({
      ok: true,
      value: {
        kind: 'event',
        event: {
          kind: 'sent',
          deliveryId,
          messageId: '19421777835146490',
          at: new Date(1_791_201_540_000),
        },
      },
    })
  })

  it('takes a MessageID number only while it is still exact', () => {
    const small = parseMailjetEvent({ ...raw, MessageID: 1234567 })
    expect(
      small.ok && small.value.kind === 'event' && small.value.event.messageId,
    ).toBe('1234567')
    expect(parseMailjetEvent({ ...raw, MessageID: 19421777835146490 })).toEqual(
      {
        ok: false,
        error: 'malformed',
      },
    )
  })

  it('matches on CustomID alone when the event has no MessageID', () => {
    const { MessageID: _, ...rest } = raw
    const parsed = parseMailjetEvent(rest)
    expect(
      parsed.ok &&
        parsed.value.kind === 'event' &&
        'messageId' in parsed.value.event,
    ).toBe(false)
  })

  it('reads a hard bounce with its codes, and never the diagnostic text', () => {
    const parsed = parseMailjetEvent({
      ...raw,
      event: 'bounce',
      hard_bounce: true,
      error_related_to: 'recipient',
      error: 'user unknown',
      comment: 'Host or domain name not found for ola@example.no',
    })
    expect(
      parsed.ok && parsed.value.kind === 'event' && parsed.value.event,
    ).toMatchObject({
      kind: 'bounce',
      hard: true,
      problem: 'recipient:user unknown',
    })
  })

  it('counts a bounce as soft unless hard_bounce is exactly true', () => {
    const parsed = parseMailjetEvent({
      ...raw,
      event: 'bounce',
      hard_bounce: 'true',
    })
    expect(
      parsed.ok && parsed.value.kind === 'event' && parsed.value.event,
    ).toMatchObject({
      kind: 'bounce',
      hard: false,
    })
  })

  it('words a preblocked event as one code', () => {
    const parsed = parseMailjetEvent({
      ...raw,
      event: 'blocked',
      error_related_to: 'preblocked',
      error: 'preblocked',
    })
    expect(
      parsed.ok && parsed.value.kind === 'event' && parsed.value.event,
    ).toMatchObject({
      kind: 'blocked',
      problem: 'preblocked',
    })
  })

  it.each(['open', 'click', 'unsub'])('ignores %s', (kind) => {
    expect(parseMailjetEvent({ event: kind })).toEqual({
      ok: true,
      value: { kind: 'ignored' },
    })
  })

  it.each([
    ['garbage', 'not an event'],
    ['null', null],
    ['an unknown kind', { ...raw, event: 'opened' }],
    ['no time', { ...raw, time: undefined }],
    ['no CustomID', { ...raw, CustomID: undefined }],
  ])('calls %s malformed', (_, value) => {
    expect(parseMailjetEvent(value)).toEqual({ ok: false, error: 'malformed' })
  })

  it('calls a CustomID that is not a delivery id unknown', () => {
    expect(parseMailjetEvent({ ...raw, CustomID: '' })).toEqual({
      ok: false,
      error: 'unknown_id',
    })
  })
})

describe('applyDeliveryEvent (spec 0009, State transitions)', () => {
  const allowed: Record<DeliveryEvent['kind'], readonly DeliveryStatus[]> = {
    sent: ['queued', 'sent', 'failed'],
    bounce: ['queued', 'sent', 'delivered', 'failed'],
    blocked: ['queued', 'sent', 'delivered', 'failed'],
    spam: ['queued', 'sent', 'delivered', 'failed'],
  }
  const target = {
    sent: 'delivered',
    bounce: 'bounced',
    blocked: 'bounced',
    spam: 'complained',
  } as const

  for (const kind of ['sent', 'bounce', 'blocked', 'spam'] as const) {
    for (const from of deliveryStatuses) {
      const moves = allowed[kind].includes(from)
      it(`${kind} on ${from} ${moves ? `moves to ${target[kind]}` : 'is refused'}`, () => {
        const result = applyDeliveryEvent({ status: from }, event(kind), now)
        if (moves) {
          expect(result.ok && result.value.status).toBe(target[kind])
        } else {
          expect(result).toEqual({ ok: false, error: 'unknown_move' })
        }
      })
    }
  }

  it('sent sets delivered_at from the event time and stamps updated_at with now', () => {
    expect(applyDeliveryEvent(sentRow, event('sent'), now)).toEqual({
      ok: true,
      value: { status: 'delivered', sentAt, updatedAt: now, deliveredAt: at },
    })
  })

  it('a bounce after delivered keeps delivered_at as history', () => {
    const result = applyDeliveryEvent(
      { ...sentRow, status: 'delivered' },
      event('bounce'),
      now,
    )
    expect(result.ok && result.value).toEqual({
      status: 'bounced',
      sentAt,
      updatedAt: now,
      bounceHard: true,
      problem: 'recipient:user unknown',
    })
  })

  it('blocked leaves bounce_hard empty and records the problem', () => {
    const result = applyDeliveryEvent(sentRow, event('blocked'), now)
    expect(result.ok && result.value).toMatchObject({
      status: 'bounced',
      bounceHard: null,
      problem: 'preblocked',
    })
  })

  it('spam writes no delivery detail', () => {
    const result = applyDeliveryEvent(sentRow, event('spam'), now)
    expect(result.ok && result.value).toEqual({
      status: 'complained',
      sentAt,
      updatedAt: now,
    })
  })

  it('an event on a failed row clears fail_reason and fills sent_at and the message id', () => {
    const result = applyDeliveryEvent({ status: 'failed' }, event('sent'), now)
    expect(result.ok && result.value).toEqual({
      status: 'delivered',
      sentAt: at,
      updatedAt: now,
      deliveredAt: at,
      providerMessageId: '19421777835146490',
      failReason: null,
    })
  })

  it('refuses an event whose MessageID is not the row’s', () => {
    expect(
      applyDeliveryEvent(sentRow, event('bounce', { messageId: '42' }), now),
    ).toEqual({ ok: false, error: 'id_mismatch' })
  })

  it('matches on the delivery id alone when the event has no MessageID', () => {
    const { messageId: _, ...noId } = event('sent')
    const result = applyDeliveryEvent(sentRow, noId as DeliveryEvent, now)
    expect(result.ok).toBe(true)
  })

  it('bounce then sent stays bounced', () => {
    expect(
      applyDeliveryEvent({ ...sentRow, status: 'bounced' }, event('sent'), now),
    ).toEqual({ ok: false, error: 'unknown_move' })
  })
})
