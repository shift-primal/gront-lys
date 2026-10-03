import { describe, expect, it, vi } from 'vitest'
import { sendEmailTask } from '../../src/tasks/send-email.ts'

const helpers = {} as never
const appUrl = 'http://localhost:3000'

describe('send_email (spec 0006, AC-7, AC-15)', () => {
  it('renders the reset email in bokmål with the link, greeting with no name', async () => {
    const send = vi.fn(async () => {})
    await sendEmailTask({ send }, appUrl)(
      {
        to: 'ola@example.no',
        template: 'password_reset',
        link: 'http://localhost:3000/tilbakestill-passord?token=abc',
      },
      helpers,
    )
    expect(send).toHaveBeenCalledOnce()
    const [mail] = send.mock.calls[0] as unknown as [
      { to: string; subject: string; text: string },
    ]
    expect(mail.to).toBe('ola@example.no')
    expect(mail.subject).toBe('Lag nytt passord for Grønt Lys')
    expect(mail.text).toContain(
      'http://localhost:3000/tilbakestill-passord?token=abc',
    )
    expect(mail.text.startsWith('Hei!')).toBe(true)
  })

  it('throws on a payload that is not the contract, so Graphile retries and gives up', async () => {
    const send = vi.fn(async () => {})
    await expect(
      sendEmailTask({ send }, appUrl)({ to: 'ikke en adresse' }, helpers),
    ).rejects.toThrow('send_email: payload is not valid')
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses a link that is not on the app origin, and sends nothing', async () => {
    const send = vi.fn(async () => {})
    await expect(
      sendEmailTask({ send }, appUrl)(
        {
          to: 'ola@example.no',
          template: 'password_reset',
          link: 'https://evil.example/tilbakestill-passord?token=abc',
        },
        helpers,
      ),
    ).rejects.toThrow('send_email: link is not on the app origin')
    expect(send).not.toHaveBeenCalled()
  })

  it('lets a failed send throw, for a retry', async () => {
    const send = vi.fn(async () => {
      throw new Error('smtp down')
    })
    await expect(
      sendEmailTask({ send }, appUrl)(
        {
          to: 'ola@example.no',
          template: 'password_reset',
          link: 'http://localhost:3000/r',
        },
        helpers,
      ),
    ).rejects.toThrow('smtp down')
  })
})
