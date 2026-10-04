import { describe, expect, it } from 'vitest'
import {
  createSchoolForm,
  dpaDateAllowed,
  dpaFields,
  inviteLeaderForm,
} from '../../src/platform/forms.ts'

const school = {
  displayName: '  Trafikkskole Nord  ',
  slug: 'trafikkskole-nord',
  orgNumber: '910000004',
}

describe('createSchoolForm (AC-5)', () => {
  it('trims the display name and takes the agreement as optional', () => {
    const parsed = createSchoolForm.parse(school)
    expect(parsed.displayName).toBe('Trafikkskole Nord')
    expect(parsed.dpa).toBeUndefined()
  })

  it.each([
    ['an empty name', { displayName: '   ' }],
    ['a name over 120 characters', { displayName: 'x'.repeat(121) }],
    ['an org number failing mod 11', { orgNumber: '910000005' }],
    ['a slug with capitals', { slug: 'Nord' }],
    ['a slug of two characters', { slug: 'ab' }],
  ])('refuses %s', (_, change) => {
    expect(createSchoolForm.safeParse({ ...school, ...change }).success).toBe(
      false,
    )
  })

  it('accepts 120 characters and an agreement with all three fields', () => {
    const parsed = createSchoolForm.parse({
      ...school,
      displayName: 'x'.repeat(120),
      dpa: {
        signedOn: '2026-10-01',
        agreementVersion: '2026-10',
        signedBy: ' Kari ',
      },
    })
    expect(parsed.dpa?.signedBy).toBe('Kari')
  })
})

describe('dpaFields (AC-6)', () => {
  it.each([
    ['a missing field', { signedOn: '2026-10-01', agreementVersion: '1' }],
    [
      'a date that is no date',
      { signedOn: '2026-13-01', agreementVersion: '1', signedBy: 'K' },
    ],
    [
      'a version over 40 characters',
      {
        signedOn: '2026-10-01',
        agreementVersion: 'v'.repeat(41),
        signedBy: 'K',
      },
    ],
    [
      'a signer over 120 characters',
      {
        signedOn: '2026-10-01',
        agreementVersion: '1',
        signedBy: 'k'.repeat(121),
      },
    ],
  ])('refuses %s', (_, value) => {
    expect(dpaFields.safeParse(value).success).toBe(false)
  })
})

describe('dpaDateAllowed (AC-6)', () => {
  // 23:30 UTC on 4 October is already 5 October in Oslo.
  const lateEvening = new Date('2026-10-04T23:30:00Z')

  it('allows today and earlier in Europe/Oslo', () => {
    expect(dpaDateAllowed('2026-10-05', lateEvening)).toBe(true)
    expect(dpaDateAllowed('2025-01-01', lateEvening)).toBe(true)
  })

  it('refuses a date after today in Europe/Oslo', () => {
    expect(dpaDateAllowed('2026-10-06', lateEvening)).toBe(false)
    expect(dpaDateAllowed('2026-10-05', new Date('2026-10-04T12:00:00Z'))).toBe(
      false,
    )
  })
})

describe('inviteLeaderForm (AC-7)', () => {
  const invite = {
    givenName: ' Kari ',
    familyName: ' Nordmann ',
    email: ' Kari.Nordmann@Example.NO ',
  }

  it('trims the names and stores the email lower cased', () => {
    expect(inviteLeaderForm.parse(invite)).toEqual({
      givenName: 'Kari',
      familyName: 'Nordmann',
      email: 'kari.nordmann@example.no',
    })
  })

  it.each([
    ['an empty given name', { givenName: ' ' }],
    ['a family name over 120 characters', { familyName: 'n'.repeat(121) }],
    ['an email that is no email', { email: 'kari@' }],
    ['an email over 254 characters', { email: `${'k'.repeat(250)}@x.no` }],
  ])('refuses %s', (_, change) => {
    expect(inviteLeaderForm.safeParse({ ...invite, ...change }).success).toBe(
      false,
    )
  })
})
