import { describe, expect, it } from 'vitest'
import { emailColors } from '../src/colors.generated.ts'
import { renderEmail } from '../src/render.tsx'

const appUrl = 'http://localhost:3000'
const link = 'http://localhost:3000/tilbakestill-passord?token=abc_123'

describe('renderEmail (spec 0009, AC-2, AC-3)', () => {
  it('renders the reset email: subject, an HTML part and a plain text part, both with the link', async () => {
    const mail = await renderEmail(
      { template: 'password_reset', fields: { link } },
      {},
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

  it('is bokmål with a preview line, the wordmark in the header band, and the footer last', async () => {
    const { html, text } = await renderEmail(
      { template: 'password_reset', fields: { link } },
      {},
    )
    expect(html).toMatch(/<html[^>]* lang="nb"/)
    expect(html).toMatch(/<body[^>]* lang="nb"/)
    expect(html).toContain('data-skip-in-text="true">Bruk lenken innen én time')
    expect(text).not.toContain('Bruk lenken innen én time')
    expect(html).toContain('Grønt Lys</p>')
    expect(html).toContain(`background-color:${rgb(emailColors.head)}`)
    expect(html).toContain(`color:${rgb(emailColors.headText)}`)
    expect(text.trim().split('\n').at(-1)).toMatch(
      /^Ikke svar på denne e-posten\./,
    )
  })

  it('loads nothing from outside the email: no image, no stylesheet, no other link', async () => {
    const { html } = await renderEmail(
      { template: 'password_reset', fields: { link } },
      {},
    )
    expect(html).not.toMatch(/<img|<link|@import|url\(/)
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])
    expect(new Set(hrefs)).toEqual(new Set([link]))
  })
})

describe('renderEmail for a leader invite (spec 0009, AC-2, AC-3, AC-13)', () => {
  const invite = `${appUrl}/invitasjon#t=${'k'.repeat(43)}`

  it('names the school, carries the link the worker made, and says how long it works', async () => {
    const mail = await renderEmail(
      {
        template: 'leader_invite',
        fields: { schoolName: 'Eksempel <Trafikkskole>' },
      },
      { link: invite },
    )
    expect(mail.subject).toBe('Du er invitert til Grønt Lys')
    expect(mail.text).toContain(
      'Eksempel <Trafikkskole> bruker Grønt Lys, og du er invitert som faglig leder.',
    )
    // A school name is text, never markup.
    expect(mail.html).toContain('Eksempel &lt;Trafikkskole&gt;')
    expect(mail.text).toContain('Godta invitasjonen')
    expect(mail.text).toContain(
      'Lenken virker i 7 dager og kan bare brukes én gang.',
    )
    expect(mail.text).toContain(invite)
    expect(mail.html.split(`href="${invite}"`)).toHaveLength(3)
    expect(text(mail.text).at(-1)).toMatch(/^Ikke svar på denne e-posten\./)
  })

  it('refuses to render an invite without a link', async () => {
    await expect(
      renderEmail(
        { template: 'leader_invite', fields: { schoolName: 'Skole' } },
        {},
      ),
    ).rejects.toThrow('leader_invite needs a link')
  })
})

describe('renderEmail for a member invite (spec 0010, AC-7)', () => {
  const invite = `${appUrl}/invitasjon#t=${'m'.repeat(43)}`

  it('names the school and the role, and otherwise matches the leader invite', async () => {
    const mail = await renderEmail(
      {
        template: 'member_invite',
        fields: { schoolName: 'Eksempel Trafikkskole', role: 'deputy_lead' },
      },
      { link: invite },
    )
    expect(mail.subject).toBe('Du er invitert til Grønt Lys')
    expect(mail.text).toContain(
      'Eksempel Trafikkskole har invitert deg som faglig medansvarlig.',
    )
    expect(mail.text).toContain('Godta invitasjonen')
    expect(mail.text).toContain(
      'Lenken virker i 7 dager og kan bare brukes én gang.',
    )
    expect(mail.html.split(`href="${invite}"`)).toHaveLength(3)
    expect(text(mail.text).at(-1)).toMatch(/^Ikke svar på denne e-posten\./)
  })

  it('words each role', async () => {
    const lines = await Promise.all(
      (['teacher', 'office'] as const).map(async (role) => {
        const mail = await renderEmail(
          { template: 'member_invite', fields: { schoolName: 'S', role } },
          { link: invite },
        )
        return mail.text
      }),
    )
    expect(lines[0]).toContain('S har invitert deg som lærer.')
    expect(lines[1]).toContain('S har invitert deg som kontor.')
  })

  it('refuses to render without a link', async () => {
    await expect(
      renderEmail(
        {
          template: 'member_invite',
          fields: { schoolName: 'S', role: 'teacher' },
        },
        {},
      ),
    ).rejects.toThrow('member_invite needs a link')
  })
})

describe('renderEmail for the two factor notice (spec 0014, AC-15)', () => {
  const signIn = `${appUrl}/logg-inn`

  it('says two factor is off, names no one, and leads to sign in', async () => {
    const mail = await renderEmail(
      { template: 'two_factor_reset', fields: {} },
      { link: signIn },
    )
    expect(mail.subject).toBe('To-trinns innlogging er slått av')
    expect(mail.text).toContain(
      'To-trinns innlogging er slått av for kontoen din. Var det ikke deg, kontakt faglig leder.',
    )
    expect(mail.text).toContain(signIn)
    expect(mail.html.split(`href="${signIn}"`)).toHaveLength(3)
    expect(mail.text.trim().split('\n').at(-1)).toMatch(
      /^Ikke svar på denne e-posten\./,
    )
  })

  it('refuses to render without a link', async () => {
    await expect(
      renderEmail({ template: 'two_factor_reset', fields: {} }, {}),
    ).rejects.toThrow('two_factor_reset needs a link')
  })
})

describe('renderEmail for the code step lock alert (spec 0014, AC-3, AC-15)', () => {
  const forgot = `${appUrl}/glemt-passord`

  it('warns the owner, names no one, and leads to changing the password', async () => {
    const mail = await renderEmail(
      { template: 'code_step_locked', fields: {} },
      { link: forgot },
    )
    expect(mail.subject).toBe('Mange feil koder ved innlogging')
    expect(mail.text).toContain(
      'Noen skrev riktig passord til kontoen din, men feil kode mange ganger.',
    )
    expect(mail.text).toContain('Var det ikke deg, bytt passordet ditt nå.')
    expect(mail.text).toContain('Bytt passord')
    expect(mail.text).toContain(forgot)
    expect(mail.text).not.toMatch(/@/)
    expect(mail.html.split(`href="${forgot}"`)).toHaveLength(3)
  })

  it('refuses to render without a link', async () => {
    await expect(
      renderEmail({ template: 'code_step_locked', fields: {} }, {}),
    ).rejects.toThrow('code_step_locked needs a link')
  })
})

function text(plain: string): string[] {
  return plain.trim().split('\n')
}

function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  )
  return `rgb(${r},${g},${b})`
}

describe('renderEmail for an email change (spec 0014, AC-10, AC-15)', () => {
  const change = `${appUrl}/bekreft-epost?token=${'c'.repeat(43)}`

  it('asks the old address to approve, with the link and no new address', async () => {
    const mail = await renderEmail(
      { template: 'email_change_approve', fields: { link: change } },
      {},
    )
    expect(mail.subject).toBe('Godkjenn bytte av e-post')
    expect(mail.text).toContain(change)
    expect(mail.text).toContain('Godkjenn bytte')
    expect(mail.text).not.toMatch(/@/)
    expect(mail.html.split(`href="${change}"`)).toHaveLength(3)
  })

  it('asks the new address to confirm, with the link', async () => {
    const mail = await renderEmail(
      { template: 'email_change_confirm', fields: { link: change } },
      {},
    )
    expect(mail.subject).toBe('Bekreft ny e-post')
    expect(mail.text).toContain(change)
    expect(mail.text).toContain('innen én time')
    expect(mail.html.split(`href="${change}"`)).toHaveLength(3)
  })
})

describe('renderEmail for a new case notice (spec 0037, AC-5, AC-7)', () => {
  const caseLink = `${appUrl}/s/eksempel/saker/TEA-12`
  const fields = {
    schoolName: 'Eksempel Trafikkskole',
    slug: 'eksempel',
    caseType: 'tea_deviation',
    reference: 'TEA-12',
  } as const

  it('names the kind, the reference, the school and the deadline, with the case link', async () => {
    const mail = await renderEmail(
      { template: 'new_case', fields: { ...fields, dueOn: '2026-10-28' } },
      { link: caseLink },
    )
    expect(mail.subject).toBe('Ny sak: TEA-avvik, frist 28. oktober')
    expect(mail.text).toContain(
      'Det er meldt et nytt TEA-avvik (TEA-12) ved Eksempel Trafikkskole.',
    )
    expect(mail.text).toContain('Fristen er 28. oktober.')
    expect(mail.text).toContain('Åpne saken for å se hva som er meldt.')
    expect(mail.text).toContain(caseLink)
    expect(mail.text.trim().split('\n').at(-1)).toBe(
      'Ikke svar på denne e-posten. Du får den fordi du er faglig leder ved Eksempel Trafikkskole.',
    )
    expect(mail.html.split(`href="${caseLink}"`)).toHaveLength(3)
    expect(mail.html).not.toMatch(/<img|<link|@import|url\(/)
  })

  it('leaves the deadline out of a plain avvik with none', async () => {
    const mail = await renderEmail(
      {
        template: 'new_case',
        fields: { ...fields, caseType: 'deviation', reference: 'AVV-3' },
      },
      { link: `${appUrl}/s/eksempel/saker/AVV-3` },
    )
    expect(mail.subject).toBe('Ny sak: Avvik')
    expect(mail.text).toContain(
      'Det er meldt et nytt avvik (AVV-3) ved Eksempel Trafikkskole.',
    )
    expect(mail.text).not.toContain('Fristen')
  })

  it('reads the deadline as the day written, whatever the clock change', async () => {
    const mail = await renderEmail(
      { template: 'new_case', fields: { ...fields, dueOn: '2026-03-29' } },
      { link: caseLink },
    )
    expect(mail.subject).toBe('Ny sak: TEA-avvik, frist 29. mars')
  })
})
