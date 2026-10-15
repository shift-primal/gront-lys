import { describe, expect, it } from 'vitest'
import {
  canInviteLeader,
  inviteExpiresAt,
  inviteState,
  type LeaderRow,
  leaderState,
} from '../../src/tenancy/invite.ts'

const now = new Date('2026-10-04T10:00:00Z')
const later = new Date('2026-10-08T10:00:00Z')
const earlier = new Date('2026-10-01T10:00:00Z')

describe('inviteExpiresAt and inviteState (AC-8, AC-10)', () => {
  it('expires a link 7 days after it is made', () => {
    expect(inviteExpiresAt(now)).toEqual(new Date('2026-10-11T10:00:00Z'))
  })

  it('is valid until the expiry and expired from that instant on', () => {
    const expiresAt = inviteExpiresAt(now)
    expect(inviteState({ expiresAt }, now)).toBe('valid')
    expect(inviteState({ expiresAt }, new Date(expiresAt.getTime() - 1))).toBe(
      'valid',
    )
    expect(inviteState({ expiresAt }, expiresAt)).toBe('expired')
  })
})

const row = (r: Partial<LeaderRow>): LeaderRow => ({
  memberId: 'm-1',
  status: 'invited',
  email: 'kari@example.no',
  inviteExpiresAt: later,
  ...r,
})

describe('leaderState (AC-4)', () => {
  it('shows an active leader first, with the email', () => {
    expect(
      leaderState(
        [row({}), row({ status: 'active', email: 'leder@example.no' })],
        'active',
        now,
      ),
    ).toEqual({
      kind: 'active',
      memberId: 'm-1',
      email: 'leder@example.no',
      twoFactorEnabled: false,
    })
  })

  it('says whether the active leader has two factor on (spec 0014, AC-12)', () => {
    expect(
      leaderState(
        [row({ status: 'active', memberId: 'm-2', twoFactorEnabled: true })],
        'suspended',
        now,
      ),
    ).toMatchObject({ kind: 'active', memberId: 'm-2', twoFactorEnabled: true })
  })

  it('shows a waiting invite with its expiry, or that the link expired', () => {
    expect(leaderState([row({})], 'active', now)).toEqual({
      kind: 'invited',
      memberId: 'm-1',
      email: 'kari@example.no',
      expiry: { kind: 'until', at: later },
    })
    expect(
      leaderState([row({ inviteExpiresAt: earlier })], 'suspended', now),
    ).toEqual({
      kind: 'invited',
      memberId: 'm-1',
      email: 'kari@example.no',
      expiry: { kind: 'expired' },
    })
  })

  it('shows no expiry for an invite in a closed school', () => {
    expect(leaderState([row({})], 'closed', now)).toEqual({
      kind: 'invited',
      memberId: 'm-1',
      email: 'kari@example.no',
      expiry: { kind: 'none' },
    })
  })

  it('counts neither no_login nor deactivated leaders', () => {
    expect(
      leaderState(
        [row({ status: 'no_login' }), row({ status: 'deactivated' })],
        'active',
        now,
      ),
    ).toEqual({ kind: 'none' })
    expect(leaderState([], 'active', now)).toEqual({ kind: 'none' })
  })
})

describe('canInviteLeader (AC-7)', () => {
  const open = { status: 'active', dpaSignedOn: '2026-10-01' } as const
  const free = { activeFagligLeders: 0, pendingLeaderInviteId: undefined }

  it('allows an invite to an open school with an agreement and no leader', () => {
    expect(canInviteLeader(open, free, undefined).ok).toBe(true)
    expect(
      canInviteLeader({ ...open, status: 'suspended' }, free, undefined).ok,
    ).toBe(true)
    expect(canInviteLeader(open, free, 'no_login').ok).toBe(true)
  })

  it.each([
    ['school_closed', { ...open, status: 'closed' as const }, free, undefined],
    ['dpa_missing', { ...open, dpaSignedOn: undefined }, free, undefined],
    ['faglig_leder_taken', open, { ...free, activeFagligLeders: 1 }, undefined],
    [
      'faglig_leder_invite_pending',
      open,
      { ...free, pendingLeaderInviteId: 'm1' },
      undefined,
    ],
    ['already_member', open, free, 'active' as const],
    ['already_member', open, free, 'deactivated' as const],
  ])('refuses with %s', (error, school, leaders, existing) => {
    expect(canInviteLeader(school, leaders, existing)).toEqual({
      ok: false,
      error,
    })
  })

  it('answers a closed school first, whatever else is wrong', () => {
    expect(
      canInviteLeader(
        { status: 'closed', dpaSignedOn: undefined },
        { activeFagligLeders: 1, pendingLeaderInviteId: undefined },
        'active',
      ),
    ).toEqual({ ok: false, error: 'school_closed' })
  })
})
