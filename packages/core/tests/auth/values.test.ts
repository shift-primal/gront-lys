import { describe, expect, it } from 'vitest'
import {
  accountEventKindSchema,
  accountEventKinds,
  maxPasswordLength,
  minPasswordLength,
  sessionExpiresInSeconds,
  sessionUpdateAgeSeconds,
  signInFailedReasons,
} from '../../src/auth/values.ts'

describe('auth values (spec 0006)', () => {
  it('records exactly the eight account event kinds (AC-11, spec 0008 AC-11)', () => {
    expect([...accountEventKinds].sort()).toEqual(
      [
        'invite_accepted',
        'password_set',
        'reset_done',
        'reset_requested',
        'session_revoked',
        'sign_in',
        'sign_in_failed',
        'sign_out',
      ].sort(),
    )
  })

  it('refuses an event kind outside that list', () => {
    expect(accountEventKindSchema.safeParse('sign_in').success).toBe(true)
    expect(accountEventKindSchema.safeParse('sign_up').success).toBe(false)
    expect(accountEventKindSchema.safeParse('').success).toBe(false)
  })

  it('gives a failed sign in only the two reasons, wrong password or throttled (AC-11)', () => {
    expect([...signInFailedReasons].sort()).toEqual([
      'throttled',
      'wrong_password',
    ])
  })

  it('bounds passwords at 12 to 128 characters (AC-8)', () => {
    expect(minPasswordLength).toBe(12)
    expect(maxPasswordLength).toBe(128)
  })

  it('keeps a session 7 days and slides it at most once per 5 minutes (AC-4)', () => {
    expect(sessionExpiresInSeconds).toBe(7 * 24 * 60 * 60)
    expect(sessionUpdateAgeSeconds).toBe(5 * 60)
  })
})
