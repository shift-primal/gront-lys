import { describe, expect, it } from 'vitest'
import { isValidOrgNumber, isValidSlug } from '../../src/tenancy/validate.ts'

describe('isValidSlug', () => {
  it.each(['abc', 'trafikkskole-nord', 'a1-b2-c3', 'x'.repeat(48)])(
    'accepts %s',
    (slug) => {
      expect(isValidSlug(slug)).toBe(true)
    },
  )

  it.each([
    'ab',
    'x'.repeat(49),
    'Trafikk',
    '-start',
    'end-',
    'two--dashes',
    'æøå',
    'with space',
  ])('rejects %s', (slug) => {
    expect(isValidSlug(slug)).toBe(false)
  })
})

describe('isValidOrgNumber', () => {
  // 100000040 has check digit 0 (the sum is a multiple of 11).
  it.each(['974760673', '923609016', '910000004', '100000040'])(
    'accepts %s',
    (n) => {
      expect(isValidOrgNumber(n)).toBe(true)
    },
  )

  it('rejects a wrong check digit', () => {
    expect(isValidOrgNumber('974760674')).toBe(false)
  })

  it('rejects a number whose check digit would be 10', () => {
    // 11 - (sum mod 11) is 10 for these first eight digits, so no ninth digit can be valid.
    const invalid = Array.from({ length: 10 }, (_, d) => `10000013${d}`)
    expect(invalid.filter(isValidOrgNumber)).toEqual([])
  })

  it.each(['97476067', '9747606730', '97476067a', ' 974760673'])(
    'rejects the malformed %j',
    (n) => {
      expect(isValidOrgNumber(n)).toBe(false)
    },
  )
})
