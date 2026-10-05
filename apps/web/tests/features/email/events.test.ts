import { describe, expect, it, vi } from 'vitest'
import {
  type ApplyEvent,
  type EmailEventsDeps,
  handleMailjetEvents,
  maxEventsBytes,
} from '../../../src/features/email/events.ts'

const secret = 's'.repeat(40)
const deliveryId = '0b6f3c1e-8a2d-4f5b-9c7e-1d2a3b4c5d6e'
const otherId = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
const now = new Date('2026-10-05T12:00:00Z')
const basic = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`

function setup(apply?: ApplyEvent) {
  const deps = {
    secret,
    apply: vi.fn<ApplyEvent>(
      apply ??
        (async () => ({
          ok: true,
          value: { template: 'password_reset', status: 'delivered' },
        })),
    ),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    report: vi.fn(),
    reportError: vi.fn(),
    now: () => now,
  } satisfies EmailEventsDeps
  return deps
}

function post(
  body: string,
  authorization: string | undefined = basic('mailjet', secret),
): Request {
  return new Request('http://localhost:3000/api/email/events', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authorization ? { authorization } : {}),
    },
    body,
  })
}

// Mailjet writes `MessageID` as a bare JSON number, here one past 2^53.
const sentEvent = `{"event":"sent","time":1791201540,"MessageID":19421777835146490,"CustomID":"${deliveryId}","email":"ola@example.no","mj_message_id":"19421777835146490"}`

describe('POST /api/email/events (spec 0009, AC-6)', () => {
  it('answers 404 when no webhook secret is set', async () => {
    const deps = { ...setup(), secret: undefined }
    const response = await handleMailjetEvents(post(sentEvent), deps)
    expect(response.status).toBe(404)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it.each([
    ['no auth', undefined],
    ['a wrong secret', basic('mailjet', 'x'.repeat(40))],
    ['a wrong user', basic('admin', secret)],
  ])('answers 401 to %s before any database work', async (_, auth) => {
    const deps = setup()
    const response = await handleMailjetEvents(
      post(sentEvent, auth ?? ''),
      deps,
    )
    expect(response.status).toBe(401)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it('applies a sent event with its 17 digit MessageID kept exact', async () => {
    const deps = setup()
    const response = await handleMailjetEvents(post(sentEvent), deps)
    expect(response.status).toBe(200)
    expect(deps.apply).toHaveBeenCalledWith({
      event: {
        kind: 'sent',
        deliveryId,
        messageId: '19421777835146490',
        at: new Date(1_791_201_540_000),
      },
      now,
    })
  })

  it('handles each event of an array on its own: one good, one unknown, one ignored', async () => {
    const deps = setup(async ({ event }) =>
      event.deliveryId === deliveryId
        ? {
            ok: true,
            value: { template: 'leader_invite', status: 'delivered' },
          }
        : { ok: false, error: 'unknown_id' },
    )
    const body = `[${sentEvent},${sentEvent.replace(deliveryId, otherId)},{"event":"open","CustomID":"${deliveryId}"}]`
    const response = await handleMailjetEvents(post(body), deps)
    expect(response.status).toBe(200)
    expect(deps.apply).toHaveBeenCalledTimes(2)
    expect(deps.log.info).toHaveBeenCalledWith(
      {
        event: 'email_event_refused',
        deliveryId: otherId,
        kind: 'sent',
        reason: 'unknown_id',
      },
      'email event refused',
    )
    expect(deps.log.info).toHaveBeenCalledWith(
      {
        event: 'email_events',
        applied: 1,
        refused: 1,
        ignored: 1,
        malformed: 0,
      },
      'email events handled',
    )
  })

  it('sends a Sentry warning with the delivery id and template on a spam complaint', async () => {
    const deps = setup(async () => ({
      ok: true,
      value: { template: 'leader_invite', status: 'complained' },
    }))
    const body = sentEvent.replace('"sent"', '"spam"')
    expect((await handleMailjetEvents(post(body), deps)).status).toBe(200)
    expect(deps.report).toHaveBeenCalledWith({
      level: 'warning',
      message: 'email marked as spam',
      tags: { deliveryId, template: 'leader_invite' },
    })
  })

  it('sends no warning for a spam event the row refused', async () => {
    const deps = setup(async () => ({ ok: false, error: 'unknown_move' }))
    const body = sentEvent.replace('"sent"', '"spam"')
    await handleMailjetEvents(post(body), deps)
    expect(deps.report).not.toHaveBeenCalled()
  })

  it.each([
    ['not JSON', 'not json at all'],
    ['an unknown shape', '[{"event":"sent"}]'],
  ])('answers 200 to %s, and tells Sentry once', async (_, body) => {
    const deps = setup()
    const response = await handleMailjetEvents(post(body), deps)
    expect(response.status).toBe(200)
    expect(deps.apply).not.toHaveBeenCalled()
    expect(deps.report).toHaveBeenCalledWith({
      level: 'warning',
      message: 'malformed email events',
      tags: { count: '1' },
    })
  })

  it('answers 500 when the database fails, so Mailjet sends the batch again', async () => {
    const deps = setup(async () => {
      throw new Error('connection terminated')
    })
    const response = await handleMailjetEvents(post(sentEvent), deps)
    expect(response.status).toBe(500)
    expect(deps.reportError).toHaveBeenCalledOnce()
    expect(deps.log.error).toHaveBeenCalledWith(
      { event: 'email_events_failed' },
      'email_events_failed',
    )
  })

  it('answers 413 to a body over 256 KB', async () => {
    const deps = setup()
    const body = `[${`${sentEvent},`.repeat(Math.ceil(maxEventsBytes / sentEvent.length))}${sentEvent}]`
    const response = await handleMailjetEvents(post(body), deps)
    expect(response.status).toBe(413)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it('never logs or reports an address (AC-8)', async () => {
    const deps = setup(async ({ event }) =>
      event.kind === 'spam'
        ? {
            ok: true,
            value: { template: 'password_reset', status: 'complained' },
          }
        : { ok: false, error: 'id_mismatch' },
    )
    const body = `[${sentEvent},${sentEvent.replace('"sent"', '"spam"')},"junk"]`
    await handleMailjetEvents(post(body), deps)
    const written = JSON.stringify([
      deps.log.info.mock.calls,
      deps.log.warn.mock.calls,
      deps.log.error.mock.calls,
      deps.report.mock.calls,
    ])
    expect(written).not.toContain('@')
  })
})
