import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { readDeliveryStatus, markSent, markFailed, issueInviteForEmail } =
  vi.hoisted(() => ({
    readDeliveryStatus: vi.fn(),
    markSent: vi.fn(),
    markFailed: vi.fn(),
    issueInviteForEmail: vi.fn(),
  }))
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  readDeliveryStatus,
  markSent,
  markFailed,
  issueInviteForEmail,
}))

const { sendEmailTask } = await import('../../src/tasks/send-email.ts')

const helpers = {} as never
const appUrl = 'http://localhost:3000'
const now = new Date('2026-10-04T10:00:00Z')
const deliveryId = '0199f0a4-7c1e-7d3a-9b2f-2a4c6e8f0a1b'

const reset = {
  deliveryId,
  to: 'ola@example.no',
  template: 'password_reset',
  fields: { link: 'http://localhost:3000/tilbakestill-passord?token=abc' },
}

const invite = {
  deliveryId,
  to: 'kari@example.no',
  template: 'leader_invite',
  fields: { schoolName: 'Eksempel Trafikkskole' },
}

type Mail = Record<string, string>

function task(
  send: ((message: Mail) => Promise<unknown>) | undefined,
  log = vi.fn(),
) {
  const run = sendEmailTask({
    transport: send
      ? { kind: 'sending', send: send as never }
      : { kind: 'disabled' },
    appUrl,
    platform: 'platform' as never,
    log: { info: log },
    now: () => now,
  })
  return (payload: unknown) => run(payload, helpers)
}

const sentOk = () => vi.fn(async (_mail: Mail) => ({ kind: 'sent' }))

describe('send_email (spec 0009, AC-1, AC-3, AC-7)', () => {
  beforeEach(() => {
    readDeliveryStatus.mockReset().mockResolvedValue('queued')
    markSent.mockReset().mockResolvedValue(true)
    markFailed.mockReset().mockResolvedValue(true)
    issueInviteForEmail.mockReset().mockResolvedValue(true)
  })

  it('renders the reset email in bokmål with the link, greeting with no name, and marks the row sent', async () => {
    const send = sentOk()
    await task(send)(reset)

    expect(send).toHaveBeenCalledOnce()
    const mail = send.mock.calls[0]?.[0] ?? {}
    expect(mail.deliveryId).toBe(deliveryId)
    expect(mail.template).toBe('password_reset')
    expect(mail.to).toBe('ola@example.no')
    expect(mail.subject).toBe('Lag nytt passord for Grønt Lys')
    expect(mail.text).toContain(reset.fields.link)
    expect(mail.html).toContain(reset.fields.link)
    expect(mail.text).toContain('Hei!')
    expect(mail.html).toContain('lang="nb"')
    expect(markSent).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      providerMessageId: undefined,
    })
    expect(markFailed).not.toHaveBeenCalled()
    expect(issueInviteForEmail).not.toHaveBeenCalled()
  })

  it('passes the provider message id on to the row', async () => {
    await task(async () => ({ kind: 'sent', providerMessageId: '42' }))(reset)
    expect(markSent).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      providerMessageId: '42',
    })
  })

  it.each([
    ['reset', reset],
    ['invite', invite],
  ])(
    'with the transport disabled, ends the %s row as transport_disabled, renders nothing and makes no token',
    async (_, payload) => {
      const log = vi.fn()
      await task(undefined, log)(payload)
      expect(markFailed).toHaveBeenCalledWith('platform', {
        deliveryId,
        now,
        reason: 'transport_disabled',
      })
      expect(issueInviteForEmail).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        { event: 'email_transport_disabled', deliveryId },
        'email transport disabled',
      )
    },
  )

  it('logs, and does not throw, when an event moved the row on first', async () => {
    markSent.mockResolvedValue(false)
    const log = vi.fn()
    await task(sentOk(), log)(reset)
    expect(log).toHaveBeenCalledWith(
      { event: 'email_row_moved_on', deliveryId, template: 'password_reset' },
      expect.any(String),
    )
  })

  it.each([['sent'], ['failed'], [undefined]])(
    'sends nothing and makes no token when the row is %s',
    async (status) => {
      readDeliveryStatus.mockResolvedValue(status)
      const send = sentOk()
      const log = vi.fn()
      await task(send, log)(invite)
      expect(send).not.toHaveBeenCalled()
      expect(issueInviteForEmail).not.toHaveBeenCalled()
      expect(markSent).not.toHaveBeenCalled()
      expect(JSON.stringify(log.mock.calls)).not.toContain('@')
    },
  )

  it('throws on a payload that is not the contract, so Graphile retries and gives up', async () => {
    const send = sentOk()
    await expect(task(send)({ to: 'ikke en adresse' })).rejects.toThrow(
      'send_email: payload is not valid',
    )
    // An invite never carries its link in the job.
    await expect(
      task(send)({ ...invite, fields: { ...invite.fields, link: 'x' } }),
    ).rejects.toThrow('send_email: payload is not valid')
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses a link that is not on the app origin, and sends nothing', async () => {
    const send = sentOk()
    await expect(
      task(send)({
        ...reset,
        fields: { link: 'https://evil.example/tilbakestill-passord?token=abc' },
      }),
    ).rejects.toThrow('send_email: link is not on the app origin')
    expect(send).not.toHaveBeenCalled()
  })

  it('lets a failed send throw, for a retry, and leaves the row queued', async () => {
    await expect(
      task(async () => {
        throw new Error('smtp down')
      })(reset),
    ).rejects.toThrow('smtp down')
    expect(markSent).not.toHaveBeenCalled()
    expect(markFailed).not.toHaveBeenCalled()
  })
})

describe('send_email for a leader invite (spec 0009, AC-13)', () => {
  beforeEach(() => {
    readDeliveryStatus.mockReset().mockResolvedValue('queued')
    markSent.mockReset().mockResolvedValue(true)
    markFailed.mockReset().mockResolvedValue(true)
    issueInviteForEmail.mockReset().mockResolvedValue(true)
  })

  it('makes the token, stores only its hash with a 7 day expiry, and sends the link that matches it', async () => {
    const send = sentOk()
    const log = vi.fn()
    await task(send, log)(invite)

    expect(issueInviteForEmail).toHaveBeenCalledOnce()
    const [, issued] = issueInviteForEmail.mock.calls[0] as [
      unknown,
      { deliveryId: string; tokenHash: string; expiresAt: Date },
    ]
    expect(issued.deliveryId).toBe(deliveryId)
    expect(issued.expiresAt).toEqual(new Date('2026-10-11T10:00:00Z'))
    const mail = send.mock.calls[0]?.[0] ?? {}
    const token = mail.text?.match(/#t=([A-Za-z0-9_-]{43})/)?.[1] ?? ''
    expect(createHash('sha256').update(token).digest('hex')).toBe(
      issued.tokenHash,
    )
    expect(mail.text).toContain(`http://localhost:3000/invitasjon#t=${token}`)
    expect(mail.html).toContain(`http://localhost:3000/invitasjon#t=${token}`)
    expect(mail.subject).toBe('Du er invitert til Grønt Lys')
    expect(mail.text).toContain('Eksempel Trafikkskole bruker Grønt Lys')
    expect(markSent).toHaveBeenCalledOnce()
    // The raw token reaches no log.
    expect(JSON.stringify(log.mock.calls)).not.toContain(token)
  })

  it('ends the row invite_superseded and sends nothing when the invite no longer waits for it', async () => {
    issueInviteForEmail.mockResolvedValue(false)
    const send = sentOk()
    await task(send)(invite)
    expect(send).not.toHaveBeenCalled()
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'invite_superseded',
    })
  })

  it('makes a new token on each attempt, so only the last email sent works', async () => {
    const send = vi
      .fn(async (_mail: Mail) => ({ kind: 'sent' }))
      .mockRejectedValueOnce(new Error('503'))
    const run = task(send)
    await expect(run(invite)).rejects.toThrow('503')
    await run(invite)
    const hashes = issueInviteForEmail.mock.calls.map(
      (c) => (c[1] as { tokenHash: string }).tokenHash,
    )
    expect(hashes).toHaveLength(2)
    expect(hashes[0]).not.toBe(hashes[1])
    expect(markSent).toHaveBeenCalledOnce()
  })
})
