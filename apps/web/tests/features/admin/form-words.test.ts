import { describe, expect, it } from 'vitest'
import {
  checkDisplayName,
  checkOrgNumber,
  checkSlug,
  dpaErrors,
} from '../../../src/features/admin/form-words.ts'

// Spec 0008, AC-5, AC-6: the admin forms' field checks, as words.
describe('the new school fields (AC-5)', () => {
  it('needs a display name of 1 to 120 characters after trimming', () => {
    expect(checkDisplayName('Åsane Trafikkskole')).toBeUndefined()
    expect(checkDisplayName('   ')).toBe('Fyll ut dette feltet.')
    expect(checkDisplayName('x'.repeat(121))).toBe(
      'Teksten er for lang. Bruk høyst 120 tegn.',
    )
  })

  it('accepts a slug of lowercase words joined by single hyphens, 3 to 48 characters', () => {
    expect(checkSlug('asane-trafikkskole')).toBeUndefined()
    for (const bad of [
      'ab',
      'Asane',
      'asane--x',
      '-asane',
      'asane_x',
      'x'.repeat(49),
    ]) {
      expect(checkSlug(bad), bad).toBe(
        'Adressen kan bare ha små bokstaver, tall og bindestrek, 3 til 48 tegn',
      )
    }
  })

  it('checks the org number with mod 11', () => {
    expect(checkOrgNumber('910000004')).toBeUndefined()
    expect(checkOrgNumber(' 910000004 ')).toBeUndefined()
    expect(checkOrgNumber('910000005')).toBe('Ugyldig organisasjonsnummer')
    expect(checkOrgNumber('91000000')).toBe('Ugyldig organisasjonsnummer')
  })
})

describe('dpaErrors (AC-5, AC-6)', () => {
  const full = {
    signedOn: '2026-09-01',
    agreementVersion: '2026-10',
    signedBy: 'Ola Daglig',
  }
  const empty = { signedOn: '', agreementVersion: '', signedBy: '' }

  it('lets all three stay empty on the new school form only', () => {
    expect(dpaErrors(empty, { optional: true })).toEqual({})
    const required = dpaErrors(empty, { optional: false })
    expect(Object.values(required).filter(Boolean)).toHaveLength(3)
  })

  it('needs all three together once one is filled', () => {
    const errors = dpaErrors({ ...empty, signedBy: 'Ola' }, { optional: true })
    expect(errors.signedOn).toBe('Sjekk dette feltet.')
    expect(errors.agreementVersion).toBe('Fyll ut dette feltet.')
    expect(errors.signedBy).toBeUndefined()
  })

  it('accepts a complete agreement and refuses a date that is no date', () => {
    expect(
      Object.values(dpaErrors(full, { optional: false })).filter(Boolean),
    ).toEqual([])
    expect(
      dpaErrors({ ...full, signedOn: '2026-13-01' }, { optional: false })
        .signedOn,
    ).toBe('Sjekk dette feltet.')
  })
})
