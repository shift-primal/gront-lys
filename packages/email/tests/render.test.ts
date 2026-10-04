import { describe, expect, it } from 'vitest'
import { emailColors } from '../src/colors.generated.ts'
import { renderEmail } from '../src/render.tsx'

const appUrl = 'http://localhost:3000'
const link = 'http://localhost:3000/tilbakestill-passord?token=abc_123'

describe('renderEmail (spec 0009, AC-2, AC-3)', () => {
  it('renders the reset email: subject, an HTML part and a plain text part, both with the link', async () => {
    const mail = await renderEmail(
      { template: 'password_reset', fields: { link } },
      { appUrl },
    )
    expect(mail.subject).toBe('Lag nytt passord for Grønt Lys')
    expect(mail.text).toContain(link)
    expect(mail.text).toContain('Lag nytt passord')
    expect(mail.text).toContain(
      'Ikke svar på denne e-posten. Har du spørsmål, kontakt faglig leder ved skolen din.',
    )
    // The button and the link written out below it.
    expect(mail.html.split(`href="${link}"`)).toHaveLength(3)
  })

  it('is bokmål with a preview line, the wordmark in teal text, and the footer last', async () => {
    const { html, text } = await renderEmail(
      { template: 'password_reset', fields: { link } },
      { appUrl },
    )
    expect(html).toMatch(/<html[^>]* lang="nb"/)
    expect(html).toMatch(/<body[^>]* lang="nb"/)
    expect(html).toContain('data-skip-in-text="true">Bruk lenken innen én time')
    expect(text).not.toContain('Bruk lenken innen én time')
    expect(html).toContain('Grønt Lys</p>')
    expect(html).toContain(`color:${rgb(emailColors.wordmark)}`)
    expect(text.trim().split('\n').at(-1)).toMatch(
      /^Ikke svar på denne e-posten\./,
    )
  })

  it('loads nothing from outside the email: no image, no stylesheet, no other link', async () => {
    const { html } = await renderEmail(
      { template: 'password_reset', fields: { link } },
      { appUrl },
    )
    expect(html).not.toMatch(/<img|<link|@import|url\(/)
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])
    expect(new Set(hrefs)).toEqual(new Set([link]))
  })
})

function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  )
  return `rgb(${r},${g},${b})`
}
