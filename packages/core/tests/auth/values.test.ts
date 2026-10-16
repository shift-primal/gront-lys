import { describe, expect, it } from 'vitest'
import {
  accountEventKindSchema,
  accountEventKinds,
  codeStepSeconds,
  maxPasswordLength,
  minPasswordLength,
  sessionExpiresInSeconds,
  sessionUpdateAgeSeconds,
  signInFailedReasons,
  stepUpWindowMs,
  trustedBrowserDays,
} from '../../src/auth/values.ts'

describe('auth values (spec 0006)', () => {
  it('records exactly the nineteen account event kinds (AC-11, spec 0008 AC-11, spec 0014 AC-13)', () => {
    expect([...accountEventKinds].sort()).toEqual(
      [
        'backup_code_used',
        'backup_codes_generated',
        'email_change_requested',
        'email_changed',
        'password_changed',
        'step_up_confirmed',
        'step_up_failed',
        'trusted_browsers_forgotten',
        'two_factor_disabled',
        'two_factor_enabled',
        'two_factor_reset',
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

  it('gives a failed sign in only its four reasons: wrong password, throttled, and the code step’s wrong code or lock (AC-11, spec 0014 AC-13)', () => {
    expect([...signInFailedReasons].sort()).toEqual([
      'code_locked',
      'throttled',
      'wrong_code',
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

  it('trusts a step up 10 minutes, a remembered browser 30 days and a code step 10 minutes (spec 0014, AC-3, AC-6, AC-7)', () => {
    expect(stepUpWindowMs).toBe(10 * 60 * 1000)
    expect(trustedBrowserDays).toBe(30)
    expect(codeStepSeconds).toBe(600)
  })
})
