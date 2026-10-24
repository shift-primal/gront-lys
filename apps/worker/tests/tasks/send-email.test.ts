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
const { RejectedSendError, RetryableSendError } = await import(
  '../../src/email/transport.ts'
)

// Graphile's helpers: the running attempt, of at most 8.
const attempt = (n: number) =>
  ({ job: { attempts: n, max_attempts: 8 } }) as never
const helpers = attempt(1)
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
  report = vi.fn(),
  at = helpers,
) {
  const run = sendEmailTask({
    transport: send
      ? { kind: 'sending', send: send as never }
      : { kind: 'disabled' },
    appUrl,
    platform: 'platform' as never,
    log: { info: log, warn: log },
    report,
    now: () => now,
  })
  return (payload: unknown) => run(payload, at)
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

  it('sends the two factor notice with a link to sign in on the app (spec 0014, AC-15)', async () => {
    const send = sentOk()
    await task(send)({
      deliveryId,
      to: 'ola@example.no',
      template: 'two_factor_reset',
      fields: {},
    })
    const mail = send.mock.calls[0]?.[0] ?? {}
    expect(mail.subject).toBe('To-trinns innlogging er slått av')
    expect(mail.text).toContain(`${appUrl}/logg-inn`)
    expect(issueInviteForEmail).not.toHaveBeenCalled()
    expect(markSent).toHaveBeenCalledOnce()
  })

  it('sends the code step lock alert with a link to change the password (spec 0014, AC-3, AC-15)', async () => {
    const send = sentOk()
    await task(send)({
      deliveryId,
      to: 'ola@example.no',
      template: 'code_step_locked',
      fields: {},
    })
    const mail = send.mock.calls[0]?.[0] ?? {}
    expect(mail.subject).toBe('Mange feil koder ved innlogging')
    expect(mail.text).toContain(`${appUrl}/glemt-passord`)
    expect(issueInviteForEmail).not.toHaveBeenCalled()
    expect(markSent).toHaveBeenCalledOnce()
  })

  it('sends a new case notice with a link to the case on the app (spec 0037, AC-6)', async () => {
    const send = sentOk()
    await task(send)({
      deliveryId,
      to: 'kari@example.no',
      template: 'new_case',
      fields: {
        schoolName: 'Eksempel Trafikkskole',
        slug: 'eksempel',
        caseType: 'tea_deviation',
        reference: 'TEA-12',
        dueOn: '2026-10-28',
      },
    })
    const mail = send.mock.calls[0]?.[0] ?? {}
    expect(mail.subject).toBe('Ny sak: TEA-avvik, frist 28. oktober')
    expect(mail.text).toContain(`${appUrl}/s/eksempel/saker/TEA-12`)
    expect(issueInviteForEmail).not.toHaveBeenCalled()
    expect(markSent).toHaveBeenCalledOnce()
  })

  it('refuses a new case notice whose reference is not of its kind (spec 0037, AC-5)', async () => {
    const send = sentOk()
    await expect(
      task(send)({
        deliveryId,
        to: 'kari@example.no',
        template: 'new_case',
        fields: {
          schoolName: 'Eksempel Trafikkskole',
          slug: 'eksempel',
          caseType: 'deviation',
          reference: 'TEA-12',
        },
      }),
    ).rejects.toThrow('payload is not valid')
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    ['email_change_approve', 'Godkjenn bytte av e-post'],
    ['email_change_confirm', 'Bekreft ny e-post'],
  ] as const)(
    'sends %s with the link it carries (spec 0014, AC-10)',
    async (template, subject) => {
      const send = sentOk()
      const link = `${appUrl}/bekreft-epost?token=${'c'.repeat(43)}`
      await task(send)({
        deliveryId,
        to: 'ola@example.no',
        template,
        fields: { link },
      })
      const mail = send.mock.calls[0]?.[0] ?? {}
      expect(mail.subject).toBe(subject)
      expect(mail.text).toContain(link)
      expect(issueInviteForEmail).not.toHaveBeenCalled()
      expect(markSent).toHaveBeenCalledOnce()
    },
  )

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

  it('refuses a link that is not on the app origin at once, ends the row link_refused and reports it', async () => {
    const send = sentOk()
    const report = vi.fn()
    await task(
      send,
      vi.fn(),
      report,
    )({
      ...reset,
      fields: { link: 'https://evil.example/tilbakestill-passord?token=abc' },
    })
    expect(send).not.toHaveBeenCalled()
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'link_refused',
    })
    expect(report.mock.calls[0]?.[0]).toMatchObject({
      level: 'error',
      tags: { reason: 'link_refused', code: 'link_off_origin' },
    })
  })

  it('lets any other error throw before the last attempt, and ends the row attempts_exhausted on it', async () => {
    readDeliveryStatus.mockRejectedValue(
      Object.assign(new Error('connection lost'), { code: '57P01' }),
    )
    await expect(task(sentOk())(reset)).rejects.toThrow('connection lost')
    expect(markFailed).not.toHaveBeenCalled()

    const report = vi.fn()
    await task(sentOk(), vi.fn(), report, attempt(8))(reset)
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'attempts_exhausted',
    })
    expect(report.mock.calls[0]?.[0]).toMatchObject({
      level: 'error',
      tags: { reason: 'attempts_exhausted', code: '57P01' },
    })
  })

  it('never throws once the email went, so a failed save never sends it twice', async () => {
    markSent.mockRejectedValue(new Error('connection lost'))
    const send = sentOk()
    const report = vi.fn()
    await task(send, vi.fn(), report)(reset)
    expect(send).toHaveBeenCalledTimes(1)
    expect(markSent).toHaveBeenCalledTimes(3)
    expect(markFailed).not.toHaveBeenCalled()
    expect(report.mock.calls[0]?.[0]).toMatchObject({ level: 'warning' })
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

describe('send_email failures (spec 0009, AC-5)', () => {
  beforeEach(() => {
    readDeliveryStatus.mockReset().mockResolvedValue('queued')
    markSent.mockReset().mockResolvedValue(true)
    markFailed.mockReset().mockResolvedValue(true)
    issueInviteForEmail.mockReset().mockResolvedValue(true)
  })

  it('throws a retryable error before the last attempt, and sends once when the next one passes', async () => {
    const send = vi
      .fn(async (_mail: Mail) => ({ kind: 'sent' }))
      .mockRejectedValueOnce(new RetryableSendError('http_503'))
    await expect(
      task(send, vi.fn(), vi.fn(), attempt(1))(reset),
    ).rejects.toThrow('http_503')
    await task(send, vi.fn(), vi.fn(), attempt(2))(reset)
    expect(markSent).toHaveBeenCalledOnce()
    expect(markFailed).not.toHaveBeenCalled()
  })

  it('ends a refusal as provider_rejected, without a retry, with one Sentry error and no address', async () => {
    const report = vi.fn()
    const log = vi.fn()
    await task(
      async () => {
        throw new RejectedSendError(['mj-0013'])
      },
      log,
      report,
    )(reset)
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'provider_rejected',
    })
    expect(report).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledWith({
      level: 'error',
      message: 'email could not be sent',
      tags: {
        deliveryId,
        template: 'password_reset',
        reason: 'provider_rejected',
        code: 'mj-0013',
      },
    })
    expect(JSON.stringify([report.mock.calls, log.mock.calls])).not.toContain(
      '@',
    )
  })

  it('ends a retryable error on attempt 8 of 8 as attempts_exhausted, without throwing', async () => {
    const report = vi.fn()
    await task(
      async () => {
        throw new RetryableSendError('http_503')
      },
      vi.fn(),
      report,
      attempt(8),
    )(reset)
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'attempts_exhausted',
    })
    expect(report.mock.calls[0]?.[0]).toMatchObject({
      level: 'error',
      tags: { reason: 'attempts_exhausted', code: 'http_503' },
    })
  })
})
