import { describe, expect, it } from 'vitest'
import { suggestSlug } from '../../src/tenancy/slug.ts'
import { isValidSlug } from '../../src/tenancy/validate.ts'

describe('suggestSlug (spec 0008, AC-5)', () => {
  it.each([
    ['Trafikkskole Nord', 'trafikkskole-nord'],
    ['Bærum Øvingskjøring Ås', 'baerum-ovingskjoring-as'],
    ['  --Café   Zürich!! ', 'cafe-zurich'],
    ['ABC & Co. AS', 'abc-co-as'],
    ['Skole 24/7', 'skole-24-7'],
  ])('turns %j into %j', (name, slug) => {
    expect(suggestSlug(name)).toBe(slug)
  })

  it('gives nothing when fewer than 3 characters are left', () => {
    expect(suggestSlug('')).toBeUndefined()
    expect(suggestSlug('Å')).toBeUndefined()
    expect(suggestSlug('!! ?')).toBeUndefined()
    expect(suggestSlug('ab')).toBeUndefined()
    expect(suggestSlug('abc')).toBe('abc')
  })

  it('cuts a long name to 48 characters at a word boundary', () => {
    const name = 'Trafikkskolen for Nord og Sør Trøndelag avdeling Stjørdal'
    const slug = suggestSlug(name)
    expect(slug).toBe('trafikkskolen-for-nord-og-sor-trondelag-avdeling')
    expect(slug?.length).toBeLessThanOrEqual(48)
  })

  it('keeps a cut that falls exactly on a word end, and hard cuts one long word', () => {
    expect(suggestSlug(`${'a'.repeat(48)} b`)).toBe('a'.repeat(48))
    expect(suggestSlug('x'.repeat(60))).toBe('x'.repeat(48))
  })

  it('always suggests a valid slug when it suggests one', () => {
    for (const name of [
      'Ål',
      'Øst-Agder trafikkskole',
      `${'ord '.repeat(30)}`,
      'æææ',
    ]) {
      const slug = suggestSlug(name)
      if (slug !== undefined) expect(isValidSlug(slug)).toBe(true)
    }
  })
})
