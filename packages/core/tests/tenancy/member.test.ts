import { describe, expect, it } from 'vitest'
import {
  canHaveTeacherProfile,
  type HandoverMember,
  handover,
  type LeaderContext,
  type MemberAction,
  type MemberState,
  memberTransition,
} from '../../src/tenancy/member.ts'

const now = new Date('2026-09-25T10:00:00Z')
const user = '0199a1b2-0000-7000-8000-000000000001'
const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const earlierLeaderId = '0199a1b2-0000-7000-8000-00000000000b'
const inviteId = '0199a1b2-0000-7000-8000-00000000000c'

const noLeader: LeaderContext = {
  now,
  activeFagligLeders: 0,
  activeLeaderId: undefined,
  pendingLeaderInviteId: undefined,
}
const withLeader: LeaderContext = {
  now,
  activeFagligLeders: 1,
  activeLeaderId: leaderId,
  pendingLeaderInviteId: undefined,
}

function state(
  status: MemberState['status'],
  extra: Partial<MemberState> = {},
): MemberState {
  return {
    id: '0199a1b2-0000-7000-8000-000000000100',
    role: 'teacher',
    status,
    userId: status === 'no_login' ? undefined : user,
    invitedByMemberId: undefined,
    deactivatedAt:
      status === 'deactivated' ? new Date('2026-03-14T10:00:00Z') : undefined,
    anonymisedAt: undefined,
    ...extra,
  }
}

const invalid = { ok: false, error: 'invalid_transition' }

describe('memberTransition', () => {
  describe('invite, accept and revoke', () => {
    it('invites a no_login member, linking the account and the inviting member', () => {
      expect(
        memberTransition(
          state('no_login'),
          { kind: 'invite', userId: user, invitedByMemberId: leaderId },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'invited', userId: user, invitedByMemberId: leaderId },
      })
    })

    it('records no inviting member when the platform invites', () => {
      const result = memberTransition(
        state('no_login', { role: 'faglig_leder' }),
        { kind: 'invite', userId: user, invitedByMemberId: undefined },
        noLeader,
      )
      expect(result).toEqual({
        ok: true,
        value: {
          status: 'invited',
          userId: user,
          invitedByMemberId: undefined,
        },
      })
      expect(result.ok && 'invitedByMemberId' in result.value).toBe(true)
    })

    it('activates an invited member on accept and clears the inviter', () => {
      expect(
        memberTransition(
          state('invited', { invitedByMemberId: leaderId }),
          { kind: 'accept' },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'active', invitedByMemberId: undefined },
      })
    })

    it('activates a faglig leder invite when the school has no active leader', () => {
      expect(
        memberTransition(
          state('invited', { role: 'faglig_leder' }),
          { kind: 'accept' },
          noLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'active', invitedByMemberId: undefined },
      })
    })

    it('unlinks the login and the inviter when an invite is revoked', () => {
      expect(
        memberTransition(
          state('invited', { invitedByMemberId: leaderId }),
          { kind: 'revoke' },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: {
          status: 'no_login',
          userId: undefined,
          invitedByMemberId: undefined,
        },
      })
    })
  })

  describe('a faglig leder invite beside an active leader (AC-6)', () => {
    const successor = (invitedByMemberId: string | undefined) =>
      state('invited', { role: 'faglig_leder', invitedByMemberId })

    it('returns handover_required when the active leader made the invite', () => {
      expect(
        memberTransition(successor(leaderId), { kind: 'accept' }, withLeader),
      ).toEqual({ ok: false, error: 'handover_required' })
    })

    it('refuses an invite the platform made, so it never displaces a leader', () => {
      expect(
        memberTransition(successor(undefined), { kind: 'accept' }, withLeader),
      ).toEqual(invalid)
    })

    it('refuses an invite an earlier leader made', () => {
      expect(
        memberTransition(
          successor(earlierLeaderId),
          { kind: 'accept' },
          withLeader,
        ),
      ).toEqual(invalid)
    })

    it('leaves a teacher invite alone, whoever made it', () => {
      expect(
        memberTransition(
          state('invited', { invitedByMemberId: earlierLeaderId }),
          { kind: 'accept' },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'active', invitedByMemberId: undefined },
      })
    })
  })

  describe('deactivate and reactivate', () => {
    it('deactivates an active member and starts the retention clock with the time passed in', () => {
      const result = memberTransition(
        state('active'),
        { kind: 'deactivate' },
        withLeader,
      )

      expect(result).toEqual({
        ok: true,
        value: { status: 'deactivated', deactivatedAt: now },
      })
      expect(result.ok && 'deactivatedAt' in result.value).toBe(true)
      if (result.ok && 'deactivatedAt' in result.value) {
        expect(result.value.deactivatedAt).toBe(now)
      }
    })

    it('deactivates a no_login member and leaves the login column alone', () => {
      const result = memberTransition(
        state('no_login'),
        { kind: 'deactivate' },
        withLeader,
      )

      expect(result).toEqual({
        ok: true,
        value: { status: 'deactivated', deactivatedAt: now },
      })
      expect(result.ok && 'userId' in result.value).toBe(false)
    })

    it('reactivates a member with a login and clears deactivated_at', () => {
      expect(
        memberTransition(
          state('deactivated'),
          { kind: 'reactivate' },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'active', deactivatedAt: undefined },
      })
    })

    it('refuses to reactivate a member with no linked account', () => {
      expect(
        memberTransition(
          state('deactivated', { userId: undefined }),
          { kind: 'reactivate' },
          noLeader,
        ),
      ).toEqual(invalid)
    })

    it('returns faglig_leder_taken when reactivating a faglig leder beside an active one (AC-6)', () => {
      const former = state('deactivated', { role: 'faglig_leder' })

      expect(
        memberTransition(former, { kind: 'reactivate' }, withLeader),
      ).toEqual({ ok: false, error: 'faglig_leder_taken' })
      expect(
        memberTransition(former, { kind: 'reactivate' }, noLeader),
      ).toEqual({
        ok: true,
        value: { status: 'active', deactivatedAt: undefined },
      })
    })

    describe('beside a waiting faglig leder invite (AC-21)', () => {
      const pending = { ...noLeader, pendingLeaderInviteId: inviteId }

      it('returns faglig_leder_invite_pending for a former faglig leder', () => {
        const former = state('deactivated', { role: 'faglig_leder' })

        expect(
          memberTransition(former, { kind: 'reactivate' }, pending),
        ).toEqual({ ok: false, error: 'faglig_leder_invite_pending' })
      })

      it('lets faglig_leder_taken win while a leader is also active', () => {
        const former = state('deactivated', { role: 'faglig_leder' })

        expect(
          memberTransition(
            former,
            { kind: 'reactivate' },
            { ...withLeader, pendingLeaderInviteId: inviteId },
          ),
        ).toEqual({ ok: false, error: 'faglig_leder_taken' })
      })

      it.each(['teacher', 'deputy_lead', 'office'] as const)(
        'ignores the invite when reactivating a %s',
        (role) => {
          expect(
            memberTransition(
              state('deactivated', { role }),
              { kind: 'reactivate' },
              pending,
            ),
          ).toEqual({
            ok: true,
            value: { status: 'active', deactivatedAt: undefined },
          })
        },
      )

      it('lets the waiting invite itself be revoked', () => {
        const invite = state('invited', {
          id: inviteId,
          role: 'faglig_leder',
          invitedByMemberId: earlierLeaderId,
        })

        expect(memberTransition(invite, { kind: 'revoke' }, pending)).toEqual({
          ok: true,
          value: {
            status: 'no_login',
            userId: undefined,
            invitedByMemberId: undefined,
          },
        })
      })
    })
  })

  describe('the last faglig leder (AC-15)', () => {
    const leader = state('active', { id: leaderId, role: 'faglig_leder' })

    it('refuses to deactivate the only active faglig leder', () => {
      expect(
        memberTransition(leader, { kind: 'deactivate' }, withLeader),
      ).toEqual({ ok: false, error: 'last_faglig_leder' })
      expect(
        memberTransition(
          leader,
          { kind: 'deactivate', noSuccessor: false },
          withLeader,
        ),
      ).toEqual({ ok: false, error: 'last_faglig_leder' })
    })

    it('deactivates the leader when the action states there is no successor yet', () => {
      expect(
        memberTransition(
          leader,
          { kind: 'deactivate', noSuccessor: true },
          withLeader,
        ),
      ).toEqual({
        ok: true,
        value: { status: 'deactivated', deactivatedAt: now },
      })
    })

    it('does not affect a teacher, or a faglig leder who never logged in', () => {
      expect(
        memberTransition(state('active'), { kind: 'deactivate' }, withLeader)
          .ok,
      ).toBe(true)
      expect(
        memberTransition(
          state('no_login', { role: 'faglig_leder' }),
          { kind: 'deactivate' },
          withLeader,
        ).ok,
      ).toBe(true)
    })
  })

  describe('anonymise (AC-16)', () => {
    const left = state('deactivated', {
      deactivatedAt: new Date('2026-03-14T10:00:00Z'),
    })
    const at = (iso: string): LeaderContext => ({
      ...noLeader,
      now: new Date(iso),
    })

    it.each(['no_login', 'invited', 'active'] as const)(
      'refuses a member that is %s',
      (status) => {
        expect(
          memberTransition(
            state(status),
            { kind: 'anonymise' },
            at('2040-01-01T12:00:00Z'),
          ),
        ).toEqual(invalid)
      },
    )

    it('refuses while 31 December of the fifth year has not passed in Oslo', () => {
      expect(
        memberTransition(
          left,
          { kind: 'anonymise' },
          at('2031-12-31T22:59:00Z'),
        ),
      ).toEqual({ ok: false, error: 'retention_not_reached' })
    })

    it('clears the names and login once it has, with the time passed in', () => {
      const ctx = at('2031-12-31T23:00:00Z')
      const result = memberTransition(left, { kind: 'anonymise' }, ctx)

      expect(result).toEqual({
        ok: true,
        value: {
          status: 'deactivated',
          userId: undefined,
          givenName: undefined,
          familyName: undefined,
          anonymisedAt: ctx.now,
        },
      })
      if (!result.ok || !('anonymisedAt' in result.value)) {
        throw new Error('expected an anonymised change')
      }
      expect(result.value.anonymisedAt).toBe(ctx.now)
    })

    it('refuses a deactivated member with no deactivated_at, rather than guess the date', () => {
      expect(
        memberTransition(
          state('deactivated', { deactivatedAt: undefined }),
          { kind: 'anonymise' },
          at('2040-01-01T12:00:00Z'),
        ),
      ).toEqual(invalid)
    })
  })

  it('treats anonymised as terminal', () => {
    const gone = state('deactivated', { userId: undefined, anonymisedAt: now })
    const later = { ...noLeader, now: new Date('2040-01-01T12:00:00Z') }
    for (const kind of [
      'accept',
      'revoke',
      'deactivate',
      'reactivate',
      'anonymise',
    ] as const) {
      expect(memberTransition(gone, { kind }, later)).toEqual(invalid)
    }
    expect(
      memberTransition(gone, { kind: 'changeRole', to: 'office' }, later),
    ).toEqual(invalid)
    expect(
      memberTransition(
        gone,
        { kind: 'invite', userId: user, invitedByMemberId: undefined },
        later,
      ),
    ).toEqual(invalid)
  })

  it('allows exactly the transitions the spec lists, and nothing else', () => {
    const later = { ...noLeader, now: new Date('2040-01-01T12:00:00Z') }
    const actions: readonly MemberAction[] = [
      { kind: 'invite', userId: user, invitedByMemberId: undefined },
      { kind: 'accept' },
      { kind: 'revoke' },
      { kind: 'deactivate' },
      { kind: 'reactivate' },
      { kind: 'anonymise' },
      { kind: 'changeRole', to: 'office' },
    ]
    const statuses = ['no_login', 'invited', 'active', 'deactivated'] as const

    const allowed = actions.flatMap((action) =>
      statuses
        .filter((status) => memberTransition(state(status), action, later).ok)
        .map((status) => `${action.kind} from ${status}`),
    )

    expect(allowed).toEqual([
      'invite from no_login',
      'accept from invited',
      'revoke from invited',
      'deactivate from no_login',
      'deactivate from active',
      'reactivate from deactivated',
      'anonymise from deactivated',
      'changeRole from no_login',
      'changeRole from active',
    ])
  })

  describe('changeRole (spec 0010, AC-11)', () => {
    it('moves an active or no_login member between teacher, deputy and office, never to deputy', () => {
      expect(
        memberTransition(
          state('active'),
          { kind: 'changeRole', to: 'deputy_lead' },
          withLeader,
        ),
      ).toEqual(invalid)
      expect(
        memberTransition(
          state('active', { role: 'deputy_lead' }),
          { kind: 'changeRole', to: 'office' },
          withLeader,
        ),
      ).toEqual({ ok: true, value: { status: 'active', role: 'office' } })
      expect(
        memberTransition(
          state('no_login', { role: 'office' }),
          { kind: 'changeRole', to: 'teacher' },
          withLeader,
        ),
      ).toEqual({ ok: true, value: { status: 'no_login', role: 'teacher' } })
    })

    it('refuses the same role, a faglig leder, and an invited or deactivated member', () => {
      const to = { kind: 'changeRole', to: 'teacher' } as const
      expect(memberTransition(state('active'), to, withLeader)).toEqual(invalid)
      expect(
        memberTransition(
          state('active', { role: 'faglig_leder' }),
          to,
          withLeader,
        ),
      ).toEqual(invalid)
      expect(
        memberTransition(state('invited', { role: 'office' }), to, withLeader),
      ).toEqual(invalid)
      expect(
        memberTransition(
          state('deactivated', { role: 'office' }),
          to,
          withLeader,
        ),
      ).toEqual(invalid)
    })
  })
})

describe('areaRole (spec 0015, AC-10, AC-11)', () => {
  it('moves an active teacher to deputy and back', () => {
    expect(
      memberTransition(
        state('active'),
        { kind: 'areaRole', to: 'deputy_lead' },
        withLeader,
      ),
    ).toEqual({ ok: true, value: { status: 'active', role: 'deputy_lead' } })
    expect(
      memberTransition(
        state('active', { role: 'deputy_lead' }),
        { kind: 'areaRole', to: 'teacher' },
        withLeader,
      ),
    ).toEqual({ ok: true, value: { status: 'active', role: 'teacher' } })
  })

  it('refuses office, the leader, the same role and anyone not active', () => {
    const to = { kind: 'areaRole', to: 'deputy_lead' } as const
    for (const target of [
      state('active', { role: 'office' }),
      state('active', { role: 'faglig_leder' }),
      state('active', { role: 'deputy_lead' }),
      state('no_login'),
    ]) {
      expect(memberTransition(target, to, withLeader)).toEqual(invalid)
    }
  })
})

describe('handover (AC-6, AC-19)', () => {
  const outgoing: HandoverMember = {
    id: leaderId,
    role: 'faglig_leder',
    status: 'active',
    invitedByMemberId: undefined,
  }
  const member = (extra: Partial<HandoverMember>): HandoverMember => ({
    id: '0199a1b2-0000-7000-8000-000000000200',
    role: 'teacher',
    status: 'active',
    invitedByMemberId: undefined,
    ...extra,
  })
  const steppedDown = { status: 'active', role: 'teacher' }

  it('makes the invited successor the active faglig leder and the old leader a teacher, revoking nothing', () => {
    expect(
      handover(
        outgoing,
        member({
          id: inviteId,
          role: 'faglig_leder',
          status: 'invited',
          invitedByMemberId: leaderId,
        }),
        inviteId,
      ),
    ).toEqual({
      ok: true,
      value: {
        outgoing: steppedDown,
        incoming: { status: 'active', invitedByMemberId: undefined },
      },
    })
  })

  it.each(['teacher', 'deputy_lead'] as const)(
    'promotes an active %s to faglig leder',
    (role) => {
      expect(handover(outgoing, member({ role }), undefined)).toEqual({
        ok: true,
        value: {
          outgoing: steppedDown,
          incoming: { status: 'active', role: 'faglig_leder' },
        },
      })
    },
  )

  it('revokes the waiting successor invite when an active teacher takes over (AC-19)', () => {
    expect(handover(outgoing, member({}), inviteId)).toEqual({
      ok: true,
      value: {
        outgoing: steppedDown,
        incoming: { status: 'active', role: 'faglig_leder' },
        revoke: {
          id: inviteId,
          change: {
            status: 'no_login',
            userId: undefined,
            invitedByMemberId: undefined,
          },
        },
      },
    })
  })

  it('refuses an invited successor that is not the waiting invite', () => {
    const successor = member({
      role: 'faglig_leder',
      status: 'invited',
      invitedByMemberId: leaderId,
    })

    expect(handover(outgoing, successor, inviteId)).toEqual(invalid)
    expect(handover(outgoing, successor, undefined)).toEqual(invalid)
  })

  it.each([
    ['an office member', member({ role: 'office' })],
    [
      'a successor invited by someone else',
      member({
        role: 'faglig_leder',
        status: 'invited',
        invitedByMemberId: earlierLeaderId,
      }),
    ],
    [
      'a successor the platform invited',
      member({ role: 'faglig_leder', status: 'invited' }),
    ],
    ['an invited teacher', member({ status: 'invited' })],
    ['a deactivated teacher', member({ status: 'deactivated' })],
    ['a no_login teacher', member({ status: 'no_login' })],
    ['the outgoing leader itself', outgoing],
  ])('refuses %s as incoming', (_, incoming) => {
    expect(handover(outgoing, incoming, incoming.id)).toEqual(invalid)
  })

  it('refuses when the outgoing member is not the active faglig leder', () => {
    const incoming = member({})
    expect(handover(member({ id: leaderId }), incoming, undefined)).toEqual(
      invalid,
    )
    expect(
      handover(
        { ...outgoing, status: 'deactivated' },
        member({ role: 'deputy_lead' }),
        undefined,
      ),
    ).toEqual(invalid)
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
