import { describe, expect, it } from 'vitest'
import {
  canInviteMember,
  inviteMemberForm,
  memberActions,
  type PersonTarget,
  personState,
} from '../../src/tenancy/people.ts'

const now = new Date('2026-10-05T10:00:00Z')
const actor = '0199a1b2-0000-7000-8000-00000000000a'
const user = '0199a1b2-0000-7000-8000-000000000001'

function target(
  status: PersonTarget['status'],
  extra: Partial<PersonTarget> = {},
): PersonTarget {
  return {
    id: '0199a1b2-0000-7000-8000-000000000100',
    role: 'teacher',
    status,
    userId: status === 'no_login' ? undefined : user,
    ...extra,
  }
}

describe('canInviteMember (AC-3)', () => {
  it('allows an email with no member here, or only a no_login row', () => {
    expect(canInviteMember(undefined)).toEqual({ ok: true, value: undefined })
    expect(canInviteMember('no_login')).toEqual({ ok: true, value: undefined })
  })

  it('refuses an active or invited member, and points a deactivated one to reactivate', () => {
    expect(canInviteMember('active')).toEqual({
      ok: false,
      error: 'already_member',
    })
    expect(canInviteMember('invited')).toEqual({
      ok: false,
      error: 'already_member',
    })
    expect(canInviteMember('deactivated')).toEqual({
      ok: false,
      error: 'member_deactivated',
    })
  })
})

describe('memberActions (AC-5, AC-9 to AC-13)', () => {
  it('offers resend, a new link and withdraw on an invite', () => {
    expect(memberActions(target('invited'), actor, 'active')).toEqual([
      'resend',
      'copyLink',
      'withdraw',
    ])
  })

  it('offers role change, reset and deactivate on an active member', () => {
    expect(memberActions(target('active'), actor, 'active')).toEqual([
      'changeRole',
      'sendReset',
      'deactivate',
    ])
  })

  it('offers the two factor reset only when the account has it on (spec 0014, AC-11)', () => {
    expect(
      memberActions(
        target('active', { twoFactorEnabled: true }),
        actor,
        'active',
      ),
    ).toEqual(['changeRole', 'sendReset', 'resetTwoFactor', 'deactivate'])
    expect(
      memberActions(
        target('deactivated', { twoFactorEnabled: true }),
        actor,
        'active',
      ),
    ).toEqual(['reactivate'])
  })

  it('offers role change and deactivate on a no_login member', () => {
    expect(memberActions(target('no_login'), actor, 'active')).toEqual([
      'changeRole',
      'deactivate',
    ])
  })

  it('offers reactivate only to a deactivated member with an account', () => {
    expect(memberActions(target('deactivated'), actor, 'active')).toEqual([
      'reactivate',
    ])
    expect(
      memberActions(
        target('deactivated', { userId: undefined }),
        actor,
        'active',
      ),
    ).toEqual([])
  })

  it('offers nothing on your own row, on any faglig leder, or outside an open school', () => {
    expect(
      memberActions(target('active', { id: actor }), actor, 'active'),
    ).toEqual([])
    for (const status of [
      'invited',
      'active',
      'no_login',
      'deactivated',
    ] as const) {
      expect(
        memberActions(
          target(status, { role: 'faglig_leder' }),
          actor,
          'active',
        ),
      ).toEqual([])
      expect(memberActions(target(status), actor, 'closed')).toEqual([])
      expect(memberActions(target(status), actor, 'suspended')).toEqual([])
    }
  })
})

describe('personState (AC-1, AC-6)', () => {
  const later = new Date('2026-10-08T10:00:00Z')
  const queued = { status: 'queued' } as const

  it('passes plain states through', () => {
    for (const kind of ['active', 'deactivated', 'no_login'] as const) {
      expect(personState(kind, undefined, undefined, now)).toEqual({ kind })
    }
  })

  it('gives a live invite its expiry and email words', () => {
    expect(personState('invited', { expiresAt: later }, queued, now)).toEqual({
      kind: 'invited',
      expiry: { kind: 'until', at: later },
      inviteEmail: queued,
    })
    expect(
      personState('invited', { expiresAt: later }, undefined, now),
    ).toEqual({ kind: 'invited', expiry: { kind: 'until', at: later } })
  })

  it('drops the email words once the link has expired', () => {
    expect(personState('invited', { expiresAt: now }, queued, now)).toEqual({
      kind: 'invited',
      expiry: { kind: 'expired' },
    })
    expect(personState('invited', undefined, undefined, now)).toEqual({
      kind: 'invited',
      expiry: { kind: 'expired' },
    })
  })
})

describe('inviteMemberForm (AC-3)', () => {
  it('trims the names, lower cases the email and takes one of the three roles', () => {
    expect(
      inviteMemberForm.parse({
        givenName: ' Kari ',
        familyName: ' Nordmann ',
        email: ' Kari@Eksempel.NO ',
        role: 'office',
      }),
    ).toEqual({
      givenName: 'Kari',
      familyName: 'Nordmann',
      email: 'kari@eksempel.no',
      role: 'office',
    })
  })

  it('refuses the faglig leder role, empty or long names, and a bad email', () => {
    const valid = {
      givenName: 'Kari',
      familyName: 'Nordmann',
      email: 'kari@eksempel.no',
      role: 'teacher',
    }
    for (const bad of [
      { role: 'faglig_leder' },
      { givenName: '  ' },
      { familyName: 'x'.repeat(121) },
      { email: 'ikke-en-adresse' },
      { email: `${'a'.repeat(250)}@x.no` },
    ]) {
      expect(inviteMemberForm.safeParse({ ...valid, ...bad }).success).toBe(
        false,
      )
    }
  })
})
