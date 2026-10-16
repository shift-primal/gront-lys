import { describe, expect, it } from 'vitest'
import {
  emailChangeForm,
  emailChangeLinkMs,
  emailChangeStart,
  emailLinkStep,
} from '../../src/auth/email-change.ts'

describe('emailChangeForm (spec 0014, AC-10)', () => {
  it('trims and lower cases a valid address', () => {
    expect(emailChangeForm.parse({ newEmail: '  Ny@Skole.NO ' })).toEqual({
      newEmail: 'ny@skole.no',
    })
  })

  it('refuses a missing, invalid or too long address', () => {
    expect(emailChangeForm.safeParse({ newEmail: '' }).success).toBe(false)
    expect(emailChangeForm.safeParse({ newEmail: 'ikke-epost' }).success).toBe(
      false,
    )
    const long = `${'a'.repeat(245)}@skole.no`
    expect(long.length).toBe(254)
    expect(emailChangeForm.safeParse({ newEmail: long }).success).toBe(true)
    expect(emailChangeForm.safeParse({ newEmail: `a${long}` }).success).toBe(
      false,
    )
  })
})

describe('emailChangeStart', () => {
  it('asks the old address first when it is verified', () => {
    expect(
      emailChangeStart({
        currentEmail: 'gammel@skole.no',
        currentVerified: true,
        newEmail: 'ny@skole.no',
      }),
    ).toEqual({ ok: true, value: { step: 'approve_old' } })
  })

  it('goes straight to the new address when the old one was never verified', () => {
    expect(
      emailChangeStart({
        currentEmail: 'gammel@skole.no',
        currentVerified: false,
        newEmail: 'ny@skole.no',
      }),
    ).toEqual({ ok: true, value: { step: 'confirm_new' } })
  })

  it('refuses the current address, whatever its case', () => {
    expect(
      emailChangeStart({
        currentEmail: 'Leder@Skole.no',
        currentVerified: true,
        newEmail: 'leder@skole.no',
      }),
    ).toEqual({ ok: false, error: 'same_email' })
  })
})

describe('emailLinkStep', () => {
  const now = new Date('2026-10-16T12:00:00Z')
  const live = new Date(now.getTime() + emailChangeLinkMs)

  it('sends the approval on to the new address, and the confirmation changes it', () => {
    expect(
      emailLinkStep({ step: 'approve_old', expiresAt: live, now }),
    ).toEqual({ ok: true, value: { next: 'check_new' } })
    expect(
      emailLinkStep({ step: 'confirm_new', expiresAt: live, now }),
    ).toEqual({ ok: true, value: { next: 'changed' } })
  })

  it('treats a link at or past its hour as no link', () => {
    expect(emailLinkStep({ step: 'confirm_new', expiresAt: now, now })).toEqual(
      { ok: false, error: 'invalid_link' },
    )
  })
})
