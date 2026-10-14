import { describe, expect, it } from 'vitest'
import { roleLogin } from '../src/setup.ts'

describe('roleLogin (spec 0012, AC-11a)', () => {
  it('reads the user and the decoded password', () => {
    expect(
      roleLogin(
        'postgres://gront_lys_app:p%40ss%2Fword@127.0.0.1:54329/gront_lys',
        'gront_lys_app',
      ),
    ).toEqual({ user: 'gront_lys_app', password: 'p@ss/word' })
  })

  it('refuses a connection string for another role', () => {
    expect(() =>
      roleLogin(
        'postgres://gront_lys_owner:pw@127.0.0.1/gront_lys',
        'gront_lys_app',
      ),
    ).toThrow(
      'expected a connection string for gront_lys_app, got gront_lys_owner',
    )
  })

  it('refuses a connection string with no password', () => {
    expect(() =>
      roleLogin(
        'postgres://gront_lys_platform@127.0.0.1/gront_lys',
        'gront_lys_platform',
      ),
    ).toThrow('the gront_lys_platform connection string has no password')
  })
})
