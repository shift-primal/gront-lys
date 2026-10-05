import { describe, expect, it, vi } from 'vitest'
import { mailjetTransport } from '../../src/email/mailjet.ts'
import {
  type EmailTransport,
  RejectedSendError,
  RetryableSendError,
} from '../../src/email/transport.ts'

const message = {
  deliveryId: '0199f0a4-7c1e-7d3a-9b2f-2a4c6e8f0a1b',
  template: 'password_reset',
  to: 'ola@example.no',
  subject: 'Emne',
  text: 'Tekst',
  html: '<p>Tekst</p>',
} as const

function transport(request: (body: unknown) => Promise<{ body: unknown }>) {
  const made: EmailTransport = mailjetTransport({
    apiKey: 'key',
    apiSecret: 'secret',
    from: { name: 'Grønt Lys', email: 'ikke-svar@example.no' },
    request: request as never,
  })
  if (made.kind !== 'sending') throw new Error('expected a sending transport')
  return made
}

const success = {
  body: {
    Messages: [
      {
        Status: 'success',
        To: [
          {
            Email: message.to,
            MessageUUID: 'u',
            MessageID: 288230376151711744n,
          },
        ],
      },
    ],
  },
}

// The error a send ended with; fails the test when it did not throw.
async function refused(send: Promise<unknown>): Promise<RejectedSendError> {
  try {
    await send
  } catch (error) {
    if (error instanceof RejectedSendError) return error
    throw error
  }
  throw new Error('expected the send to be refused')
}

// A thrown answer as node-mailjet builds it.
function failure(statusCode: number | null, data?: unknown) {
  return Object.assign(new Error(`Unsuccessful: ${message.to} is invalid`), {
    statusCode,
    response: statusCode === null ? null : { data },
  })
}

describe('mailjetTransport (spec 0009, AC-4, AC-5)', () => {
  it('sends one message from EMAIL_FROM with CustomID, tracking off and no Reply-To', async () => {
    const request = vi.fn(async (_body: unknown) => success)
    const sent = await transport(request).send(message)

    expect(request).toHaveBeenCalledWith({
      Messages: [
        {
          From: { Email: 'ikke-svar@example.no', Name: 'Grønt Lys' },
          To: [{ Email: 'ola@example.no' }],
          Subject: 'Emne',
          TextPart: 'Tekst',
          HTMLPart: '<p>Tekst</p>',
          CustomID: message.deliveryId,
          TrackOpens: 'disabled',
          TrackClicks: 'disabled',
        },
      ],
    })
    expect(sent).toEqual({
      kind: 'sent',
      providerMessageId: '288230376151711744',
    })
  })

  it.each([
    ['no answer at all', failure(null)],
    ['a 429', failure(429)],
    ['a 503', failure(503)],
  ])('retries after %s', async (_, error) => {
    const send = transport(async () => {
      throw error
    }).send(message)
    await expect(send).rejects.toBeInstanceOf(RetryableSendError)
  })

  it('refuses a 400 with the message codes, and keeps no provider text', async () => {
    const send = transport(async () => {
      throw failure(400, {
        Messages: [{ Status: 'error', Errors: [{ ErrorCode: 'mj-0013' }] }],
      })
    }).send(message)
    const error = await refused(send)
    expect(error.codes).toEqual(['mj-0013'])
    expect(error.message).not.toContain('@')
  })

  it('refuses a 401 with no message body as http_401', async () => {
    const error = await refused(
      transport(async () => {
        throw failure(401, { ErrorMessage: 'API key authentication failed' })
      }).send(message),
    )
    expect(error.codes).toEqual(['http_401'])
  })

  it('refuses a 200 whose message Status is error', async () => {
    const error = await refused(
      transport(async () => ({
        body: {
          Messages: [{ Status: 'error', Errors: [{ ErrorCode: 'send-0008' }] }],
        },
      })).send(message),
    )
    expect(error.codes).toEqual(['send-0008'])
  })
})
