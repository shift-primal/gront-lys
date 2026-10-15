import { describe, expect, it } from 'vitest'
import {
  changedText,
  dateText,
  leaderWords,
  refusalText,
  schoolStatusWord,
} from '../../../src/features/admin/words.ts'

// Spec 0008, AC-4, AC-5, AC-7: the admin list's words and the refusals as the spec words them.
describe('schoolStatusWord (AC-4)', () => {
  it('names each status in bokmål with a tone', () => {
    expect(schoolStatusWord('active')).toEqual({ text: 'Aktiv', tone: 'ok' })
    expect(schoolStatusWord('suspended')).toEqual({
      text: 'Satt på pause',
      tone: 'warning',
    })
    expect(schoolStatusWord('closed')).toEqual({
      text: 'Avsluttet',
      tone: 'neutral',
    })
  })
})

describe('leaderWords (AC-4)', () => {
  it('shows an active leader with the email', () => {
    expect(
      leaderWords({
        kind: 'active',
        memberId: 'm-1',
        email: 'kari@example.no',
        twoFactorEnabled: true,
      }),
    ).toEqual({
      label: 'Aktiv',
      email: 'kari@example.no',
      detail: undefined,
    })
  })

  it('shows an invite with its expiry as an Oslo date, or that the link expired, or nothing when closed', () => {
    const until = leaderWords({
      kind: 'invited',
      memberId: 'm-1',
      email: 'kari@example.no',
      // 23:30 UTC on the 10th is already the 11th in Oslo.
      expiry: { kind: 'until', at: new Date('2026-10-10T23:30:00Z') },
    })
    expect(until.label).toBe('Invitert')
    expect(until.detail).toBe('utløper 11. okt. 2026')
    expect(
      leaderWords({
        kind: 'invited',
        memberId: 'm-1',
        email: undefined,
        expiry: { kind: 'expired' },
      }).detail,
    ).toBe('lenken er utløpt')
    expect(
      leaderWords({
        kind: 'invited',
        memberId: 'm-1',
        email: undefined,
        expiry: { kind: 'none' },
      }).detail,
    ).toBeUndefined()
  })

  it('says there is no leader', () => {
    expect(leaderWords({ kind: 'none' }).label).toBe('Ingen faglig leder')
  })
})

describe('dateText', () => {
  it('shows a stored date as that same day, whatever the time zone', () => {
    expect(dateText('2026-01-01')).toBe('1. jan. 2026')
    expect(dateText('2026-12-31')).toBe('31. des. 2026')
  })
})

describe('refusalText (AC-5, AC-7)', () => {
  it.each([
    ['invalid_org_number', 'Ugyldig organisasjonsnummer'],
    [
      'invalid_slug',
      'Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn',
    ],
    ['slug_taken', 'Adressen er allerede i bruk'],
    ['dpa_missing', 'Registrer databehandleravtalen først'],
    ['faglig_leder_taken', 'Skolen har allerede en faglig leder'],
    ['faglig_leder_invite_pending', 'Det finnes allerede en invitasjon'],
    ['school_closed', 'Skolen er avsluttet'],
    ['already_member', 'Personen er allerede med i skolen'],
    ['confirm_mismatch', 'Adressen stemmer ikke'],
  ])('words %s as the spec does', (error, text) => {
    expect(refusalText(error)).toBe(text)
  })

  it('falls back to a plain retry line for anything unknown', () => {
    expect(refusalText('something_else')).toBe(
      'Noe gikk galt. Prøv igjen om litt.',
    )
  })
})

describe('changedText (AC-6, AC-14)', () => {
  it('words a change made since the page loaded, for the page to load again', () => {
    const reloaded =
      'Noen endret skolen mens du hadde siden åpen. Nå ser du det siste, så du kan prøve igjen.'
    expect(changedText('stale')).toBe(reloaded)
    expect(changedText('invalid_transition')).toBe(reloaded)
    expect(changedText('school_closed')).toBe('Skolen er avsluttet')
  })

  it('answers undefined for a refusal the page shows as it is', () => {
    expect(changedText('confirm_mismatch')).toBeUndefined()
    expect(changedText('date_in_future')).toBeUndefined()
  })
})
