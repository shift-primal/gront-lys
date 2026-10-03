import { describe, expect, it } from 'vitest'
import { safeReturnPath } from '../../src/auth/return-path.ts'

const origin = 'https://app.gront-lys.no'

describe('safeReturnPath (spec 0006, AC-5)', () => {
  it.each([
    ['/s/trafikkskolen', '/s/trafikkskolen'],
    ['/s/trafikkskolen/avvik?side=2', '/s/trafikkskolen/avvik?side=2'],
    ['/konto', '/konto'],
    ['/s/a#anker', '/s/a'],
    ['/s/../konto', '/konto'],
  ])('keeps the same origin path %s as %s', (til, expected) => {
    expect(safeReturnPath(til, origin)).toBe(expected)
  })

  it.each([
    ['nothing', undefined],
    ['an empty string', ''],
    ['a protocol relative url', '//evil.example'],
    ['a backslash', '/\\evil.example'],
    ['a tab', '/\t/evil.example'],
    ['a newline', '/s/a\nSet-Cookie: x'],
    ['a NUL', '/s/a\u0000'],
    ['DEL', '/s/a\u007f'],
    ['an absolute url', 'https://evil.example'],
    ['a relative path', 's/trafikkskolen'],
    ['the sign in page', '/logg-inn'],
    ['the sign in page with a query', '/logg-inn?til=/konto'],
    ['a path that resolves to the sign in page', '/s/../logg-inn'],
    ['a javascript url', 'javascript:alert(1)'],
  ])('refuses %s', (_, til) => {
    expect(safeReturnPath(til, origin)).toBeUndefined()
  })

  it('keeps an encoded tab as a path on this site, never another host', () => {
    expect(safeReturnPath('/%09/evil.example', origin)).toBe(
      '/%09/evil.example',
    )
  })
})
