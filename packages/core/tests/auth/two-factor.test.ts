import { describe, expect, it } from 'vitest'
import {
  canResetTwoFactor,
  stepUpFresh,
  type TwoFactorResetTarget,
  twoFactorRequired,
} from '../../src/auth/two-factor.ts'

describe('twoFactorRequired (spec 0014, AC-4)', () => {
  it('requires it of a system admin and of an active faglig leder anywhere', () => {
    expect(
      twoFactorRequired({ isSystemAdmin: true, leaderSchoolCount: 0 }),
    ).toBe(true)
    expect(
      twoFactorRequired({ isSystemAdmin: false, leaderSchoolCount: 1 }),
    ).toBe(true)
    expect(
      twoFactorRequired({ isSystemAdmin: true, leaderSchoolCount: 2 }),
    ).toBe(true)
  })

  it('offers it to everyone else', () => {
    expect(
      twoFactorRequired({ isSystemAdmin: false, leaderSchoolCount: 0 }),
    ).toBe(false)
  })
})

describe('stepUpFresh (spec 0014, AC-7)', () => {
  const now = new Date('2026-10-15T12:00:00Z')
  const ago = (ms: number) => new Date(now.getTime() - ms)

  it('trusts a confirmation under 10 minutes old', () => {
    expect(stepUpFresh(ago(0), now)).toBe(true)
    expect(stepUpFresh(ago(9 * 60 * 1000 + 59_999), now)).toBe(true)
  })

  it('refuses at exactly 10 minutes, after it, with none, or from the future', () => {
    expect(stepUpFresh(ago(10 * 60 * 1000), now)).toBe(false)
    expect(stepUpFresh(ago(11 * 60 * 1000), now)).toBe(false)
    expect(stepUpFresh(undefined, now)).toBe(false)
    expect(stepUpFresh(ago(-1000), now)).toBe(false)
  })
})

describe('canResetTwoFactor (spec 0014, AC-11)', () => {
  const target: TwoFactorResetTarget = {
    memberId: 'member-teacher',
    role: 'teacher',
    status: 'active',
    userId: 'user-teacher',
    twoFactorEnabled: true,
  }
  const reset = (
    overrides: Partial<TwoFactorResetTarget> = {},
    targetProtected = false,
  ) =>
    canResetTwoFactor({
      actorMemberId: 'member-leader',
      target: { ...target, ...overrides },
      targetProtected,
    })

  it('lets a leader reset an active member whose two factor is on', () => {
    expect(reset()).toEqual({ ok: true, value: undefined })
  })

  it('refuses the leader’s own row and every faglig leder row', () => {
    expect(reset({ memberId: 'member-leader' })).toEqual({
      ok: false,
      error: 'not_allowed',
    })
    expect(reset({ role: 'faglig_leder' })).toEqual({
      ok: false,
      error: 'not_allowed',
    })
  })

  it('refuses a member who is not active or has no account', () => {
    expect(reset({ status: 'deactivated' })).toEqual({
      ok: false,
      error: 'not_allowed',
    })
    expect(reset({ status: 'invited', userId: undefined })).toEqual({
      ok: false,
      error: 'not_allowed',
    })
  })

  it('refuses an account that is a system admin or leads any school', () => {
    expect(reset({}, true)).toEqual({ ok: false, error: 'account_protected' })
  })

  it('answers not_enabled when there is nothing to reset', () => {
    expect(reset({ twoFactorEnabled: false })).toEqual({
      ok: false,
      error: 'not_enabled',
    })
  })
})
