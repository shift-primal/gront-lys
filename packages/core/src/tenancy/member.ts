import { err, ok, type Result } from '../result.ts'
import { isPastRetention } from './retention.ts'
import {
  type MemberRole,
  type MemberStatus,
  type SchoolRole,
  schoolRoles,
} from './values.ts'

export type MemberState = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly userId: string | undefined
  readonly invitedByMemberId: string | undefined
  readonly deactivatedAt: Date | undefined
  readonly anonymisedAt: Date | undefined
}

export type MemberAction =
  | {
      readonly kind: 'invite'
      readonly userId: string
      // The inviting member (scope.memberId), or undefined when the platform invites.
      readonly invitedByMemberId: string | undefined
    }
  | { readonly kind: 'accept' }
  | { readonly kind: 'revoke' }
  | { readonly kind: 'deactivate'; readonly noSuccessor?: boolean }
  | { readonly kind: 'reactivate' }
  | { readonly kind: 'anonymise' }
  // Between teacher, deputy and office only (spec 0010, AC-11), never to deputy, which follows the
  // areas (spec 0015, AC-11). The edge refuses it first while the member holds a current area.
  | { readonly kind: 'changeRole'; readonly to: SchoolRole }
  // The role following the deputy areas (spec 0015, AC-10, AC-11): an active teacher given a
  // first area, or a deputy whose last area ended.
  | { readonly kind: 'areaRole'; readonly to: 'teacher' | 'deputy_lead' }

// Read at the edge after locking the school row, in the same transaction.
export type LeaderContext = {
  readonly now: Date
  readonly activeFagligLeders: number
  readonly activeLeaderId: string | undefined
  // The school's invited faglig leder (member_one_faglig_leder_invite allows one).
  readonly pendingLeaderInviteId: string | undefined
}

// The columns to write. A key left out keeps its column; a key set to `undefined` sets it to null.
// Write it through `memberColumns` in @gront-lys/db, since Drizzle skips undefined keys.
export type MemberChange =
  | {
      readonly status: MemberStatus
      readonly role?: MemberRole
      readonly userId?: string | undefined
      readonly invitedByMemberId?: string | undefined
      readonly deactivatedAt?: Date | undefined
    }
  | {
      readonly status: 'deactivated'
      readonly userId: undefined
      readonly givenName: undefined
      readonly familyName: undefined
      readonly anonymisedAt: Date
    }

export type MemberTransitionError =
  | 'invalid_transition'
  | 'handover_required'
  | 'faglig_leder_taken'
  | 'faglig_leder_invite_pending'
  | 'last_faglig_leder'
  | 'retention_not_reached'

const revoked = {
  status: 'no_login',
  userId: undefined,
  invitedByMemberId: undefined,
} as const

export function memberTransition(
  member: MemberState,
  action: MemberAction,
  ctx: LeaderContext,
): Result<MemberChange, MemberTransitionError> {
  if (member.anonymisedAt) return err('invalid_transition')
  const leader = member.role === 'faglig_leder'
  switch (action.kind) {
    case 'invite':
      return member.status === 'no_login'
        ? ok({
            status: 'invited',
            userId: action.userId,
            invitedByMemberId: action.invitedByMemberId,
          })
        : err('invalid_transition')
    case 'accept':
      if (member.status !== 'invited') return err('invalid_transition')
      // Only the successor the active leader invited may take over, and only as a handover.
      // The caller fills activeFagligLeders and activeLeaderId from one locked read, so they agree.
      if (leader && ctx.activeFagligLeders > 0) {
        return member.invitedByMemberId !== undefined &&
          member.invitedByMemberId === ctx.activeLeaderId
          ? err('handover_required')
          : err('invalid_transition')
      }
      return ok({ status: 'active', invitedByMemberId: undefined })
    case 'revoke':
      return member.status === 'invited'
        ? ok(revoked)
        : err('invalid_transition')
    case 'deactivate':
      if (member.status !== 'active' && member.status !== 'no_login') {
        return err('invalid_transition')
      }
      // An active faglig leder is always the school's only one (member_one_faglig_leder).
      if (leader && member.status === 'active' && !action.noSuccessor) {
        return err('last_faglig_leder')
      }
      return ok({ status: 'deactivated', deactivatedAt: ctx.now })
    case 'reactivate':
      if (member.status !== 'deactivated' || !member.userId) {
        return err('invalid_transition')
      }
      if (leader && ctx.activeFagligLeders > 0) return err('faglig_leder_taken')
      // Somebody chose the invitee on purpose, so the caller withdraws the invite first.
      if (leader && ctx.pendingLeaderInviteId !== undefined) {
        return err('faglig_leder_invite_pending')
      }
      return ok({ status: 'active', deactivatedAt: undefined })
    case 'changeRole':
      if (member.status !== 'active' && member.status !== 'no_login') {
        return err('invalid_transition')
      }
      return isSchoolRole(member.role) &&
        member.role !== action.to &&
        action.to !== 'deputy_lead'
        ? ok({ status: member.status, role: action.to })
        : err('invalid_transition')
    case 'areaRole':
      return member.status === 'active' &&
        (member.role === 'teacher' || member.role === 'deputy_lead') &&
        member.role !== action.to
        ? ok({ status: member.status, role: action.to })
        : err('invalid_transition')
    case 'anonymise':
      if (member.status !== 'deactivated' || !member.deactivatedAt) {
        return err('invalid_transition')
      }
      if (!isPastRetention(member.deactivatedAt, ctx.now)) {
        return err('retention_not_reached')
      }
      return ok({
        status: 'deactivated',
        userId: undefined,
        givenName: undefined,
        familyName: undefined,
        anonymisedAt: ctx.now,
      })
  }
}

function isSchoolRole(role: MemberRole): role is SchoolRole {
  return (schoolRoles as readonly MemberRole[]).includes(role)
}

export type HandoverMember = Pick<
  MemberState,
  'id' | 'role' | 'status' | 'invitedByMemberId'
>

// The edge writes `revoke` (when present), then `outgoing`, then `incoming`, in one transaction;
// the partial unique indexes on the leader and the waiting invite reject any other order.
export function handover(
  outgoing: HandoverMember,
  incoming: HandoverMember,
  pendingLeaderInviteId: string | undefined,
): Result<
  {
    readonly outgoing: MemberChange
    readonly incoming: MemberChange
    readonly revoke?: { readonly id: string; readonly change: MemberChange }
  },
  'invalid_transition'
> {
  if (
    outgoing.role !== 'faglig_leder' ||
    outgoing.status !== 'active' ||
    incoming.id === outgoing.id
  ) {
    return err('invalid_transition')
  }
  const steppedDown = { status: 'active', role: 'teacher' } as const
  if (incoming.status === 'invited' && incoming.role === 'faglig_leder') {
    return incoming.id === pendingLeaderInviteId &&
      incoming.invitedByMemberId === outgoing.id
      ? ok({
          outgoing: steppedDown,
          incoming: { status: 'active', invitedByMemberId: undefined },
        })
      : err('invalid_transition')
  }
  // A faglig leder must be an approved teacher, so office staff cannot take over.
  if (
    incoming.status === 'active' &&
    (incoming.role === 'teacher' || incoming.role === 'deputy_lead')
  ) {
    // A waiting successor invite would block the new leader's own (AC-19).
    const promoted = {
      outgoing: steppedDown,
      incoming: { status: 'active', role: 'faglig_leder' },
    } as const
    return ok(
      pendingLeaderInviteId === undefined
        ? promoted
        : {
            ...promoted,
            revoke: { id: pendingLeaderInviteId, change: revoked },
          },
    )
  }
  return err('invalid_transition')
}

export function canHaveTeacherProfile(role: MemberRole): boolean {
  return role !== 'office'
}
