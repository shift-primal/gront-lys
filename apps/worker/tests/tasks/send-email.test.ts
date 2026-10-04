import { beforeEach, describe, expect, it, vi } from 'vitest'

const { readDeliveryStatus, markSent, markFailed } = vi.hoisted(() => ({
  readDeliveryStatus: vi.fn(),
  markSent: vi.fn(),
  markFailed: vi.fn(),
}))
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  readDeliveryStatus,
  markSent,
  markFailed,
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

function task(send: (message: unknown) => Promise<unknown>) {
  const info = vi.fn()
  const run = sendEmailTask({
    transport: { send } as never,
    appUrl,
    platform: 'platform' as never,
    log: { info },
    now: () => now,
  })
  return { run: (payload: unknown) => run(payload, helpers), info }
}

describe('send_email (spec 0009, AC-1, AC-3, AC-7)', () => {
  beforeEach(() => {
    readDeliveryStatus.mockReset().mockResolvedValue('queued')
    markSent.mockReset().mockResolvedValue(true)
    markFailed.mockReset().mockResolvedValue(true)
  })

  it('renders the reset email in bokmål with the link, greeting with no name, and marks the row sent', async () => {
    const send = vi.fn(async () => ({ kind: 'sent' }))
    await task(send).run(reset)

    expect(send).toHaveBeenCalledOnce()
    const [mail] = send.mock.calls[0] as unknown as [Record<string, string>]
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
  })

  it('passes the provider message id on to the row', async () => {
    await task(async () => ({ kind: 'sent', providerMessageId: '42' })).run(
      reset,
    )
    expect(markSent).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      providerMessageId: '42',
    })
  })

  it('ends the row failed with transport_disabled when the transport is off', async () => {
    await task(async () => ({ kind: 'disabled' })).run(reset)
    expect(markFailed).toHaveBeenCalledWith('platform', {
      deliveryId,
      now,
      reason: 'transport_disabled',
    })
    expect(markSent).not.toHaveBeenCalled()
  })

  it('logs, and does not throw, when an event moved the row on first', async () => {
    markSent.mockResolvedValue(false)
    const { run, info } = task(async () => ({ kind: 'sent' }))
    await run(reset)
    expect(info).toHaveBeenCalledWith(
      { event: 'email_row_moved_on', deliveryId, template: 'password_reset' },
      expect.any(String),
    )
  })

  it.each([['sent'], ['failed'], [undefined]])(
    'sends nothing when the row is %s',
    async (status) => {
      readDeliveryStatus.mockResolvedValue(status)
      const send = vi.fn()
      const { run, info } = task(send)
      await run(reset)
      expect(send).not.toHaveBeenCalled()
      expect(markSent).not.toHaveBeenCalled()
      expect(JSON.stringify(info.mock.calls)).not.toContain('@')
    },
  )

  it('throws on a payload that is not the contract, so Graphile retries and gives up', async () => {
    const send = vi.fn()
    await expect(task(send).run({ to: 'ikke en adresse' })).rejects.toThrow(
      'send_email: payload is not valid',
    )
    await expect(
      task(send).run({
        to: 'ola@example.no',
        template: 'password_reset',
        link: reset.fields.link,
      }),
    ).rejects.toThrow('send_email: payload is not valid')
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses a link that is not on the app origin, and sends nothing', async () => {
    const send = vi.fn()
    await expect(
      task(send).run({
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
      }).run(reset),
    ).rejects.toThrow('smtp down')
    expect(markSent).not.toHaveBeenCalled()
    expect(markFailed).not.toHaveBeenCalled()
  })
})
