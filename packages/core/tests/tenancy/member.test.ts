import { describe, expect, it } from 'vitest'
import {
  canHaveTeacherProfile,
  type MemberState,
  memberTransition,
} from '../../src/tenancy/member.ts'

const now = new Date('2026-09-25T10:00:00Z')
const user = '0199a1b2-0000-7000-8000-000000000001'

function state(
  status: MemberState['status'],
  extra: Partial<MemberState> = {},
): MemberState {
  return {
    status,
    userId: status === 'no_login' ? undefined : user,
    anonymisedAt: undefined,
    ...extra,
  }
}

const invalid = { ok: false, error: 'invalid_transition' }

describe('memberTransition', () => {
  it('invites a no_login member and links the account', () => {
    expect(
      memberTransition(
        state('no_login'),
        { kind: 'invite', userId: user },
        now,
      ),
    ).toEqual({ ok: true, value: { status: 'invited', userId: user } })
  })

  it('activates an invited member on accept', () => {
    expect(memberTransition(state('invited'), { kind: 'accept' }, now)).toEqual(
      { ok: true, value: { status: 'active' } },
    )
  })

  it('unlinks the login when an invite is revoked', () => {
    expect(memberTransition(state('invited'), { kind: 'revoke' }, now)).toEqual(
      { ok: true, value: { status: 'no_login', userId: undefined } },
    )
  })

  it('deactivates and reactivates an active member', () => {
    expect(
      memberTransition(state('active'), { kind: 'deactivate' }, now),
    ).toEqual({ ok: true, value: { status: 'deactivated' } })
    expect(
      memberTransition(state('deactivated'), { kind: 'reactivate' }, now),
    ).toEqual({ ok: true, value: { status: 'active' } })
  })

  it('refuses to reactivate a member with no linked account', () => {
    expect(
      memberTransition(
        state('deactivated', { userId: undefined }),
        { kind: 'reactivate' },
        now,
      ),
    ).toEqual(invalid)
  })

  it('anonymises from any state with the time passed in', () => {
    for (const status of [
      'no_login',
      'invited',
      'active',
      'deactivated',
    ] as const) {
      expect(
        memberTransition(state(status), { kind: 'anonymise' }, now),
      ).toEqual({
        ok: true,
        value: {
          status: 'deactivated',
          userId: undefined,
          givenName: undefined,
          familyName: undefined,
          anonymisedAt: now,
        },
      })
    }
  })

  it('treats anonymised as terminal', () => {
    const gone = state('deactivated', { userId: undefined, anonymisedAt: now })
    for (const kind of [
      'accept',
      'revoke',
      'deactivate',
      'reactivate',
      'anonymise',
    ] as const) {
      expect(memberTransition(gone, { kind }, now)).toEqual(invalid)
    }
    expect(
      memberTransition(gone, { kind: 'invite', userId: user }, now),
    ).toEqual(invalid)
  })

  it.each([
    ['invite', 'active'],
    ['invite', 'invited'],
    ['accept', 'active'],
    ['accept', 'no_login'],
    ['revoke', 'active'],
    ['deactivate', 'invited'],
    ['deactivate', 'deactivated'],
    ['reactivate', 'active'],
  ] as const)('rejects %s from %s', (kind, status) => {
    const action = kind === 'invite' ? { kind, userId: user } : { kind }
    expect(memberTransition(state(status), action, now)).toEqual(invalid)
  })

  it('allows exactly the transitions the spec lists, and nothing else', () => {
    const kinds = [
      'invite',
      'accept',
      'revoke',
      'deactivate',
      'reactivate',
      'anonymise',
    ] as const
    const statuses = ['no_login', 'invited', 'active', 'deactivated'] as const

    const allowed = kinds.flatMap((kind) =>
      statuses
        .filter((status) => {
          const action = kind === 'invite' ? { kind, userId: user } : { kind }
          return memberTransition(state(status), action, now).ok
        })
        .map((status) => `${kind} from ${status}`),
    )

    expect(allowed).toEqual([
      'invite from no_login',
      'accept from invited',
      'revoke from invited',
      'deactivate from active',
      'reactivate from deactivated',
      'anonymise from no_login',
      'anonymise from invited',
      'anonymise from active',
      'anonymise from deactivated',
    ])
  })

  it('returns the very Date passed in as anonymisedAt, never reading the clock', () => {
    const result = memberTransition(state('active'), { kind: 'anonymise' }, now)

    if (!result.ok || !('anonymisedAt' in result.value)) {
      throw new Error('expected an anonymised change')
    }
    expect(result.value.anonymisedAt).toBe(now)
  })
})

describe('canHaveTeacherProfile', () => {
  it('allows every role except office', () => {
    expect(canHaveTeacherProfile('faglig_leder')).toBe(true)
    expect(canHaveTeacherProfile('deputy_lead')).toBe(true)
    expect(canHaveTeacherProfile('teacher')).toBe(true)
    expect(canHaveTeacherProfile('office')).toBe(false)
  })
})
