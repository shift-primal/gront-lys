import type { DeliveryFailReason, DeliveryStatus } from '../email/values.ts'
import { err, ok, type Result } from '../result.ts'
import type { LeaderContext } from './member.ts'
import type { MemberStatus, SchoolStatus } from './values.ts'

const dayMs = 86_400_000

// An invite link works for 7 days (spec 0008, AC-8).
export const inviteLifetimeDays = 7

export function inviteExpiresAt(now: Date): Date {
  return new Date(now.getTime() + inviteLifetimeDays * dayMs)
}

// "Expired" is derived, never stored. The accept uses the same rule in SQL (`expires_at > now`).
export function inviteState(
  invite: { readonly expiresAt: Date },
  now: Date,
): 'valid' | 'expired' {
  return invite.expiresAt.getTime() > now.getTime() ? 'valid' : 'expired'
}

// What happened to the email carrying an invite's live link (spec 0009, AC-14).
export type InviteEmail = {
  readonly status: DeliveryStatus
  readonly failReason?: DeliveryFailReason
}

export type LeaderRow = {
  readonly memberId: string
  readonly status: MemberStatus
  readonly email: string | undefined
  // The live link's expiry, when the row has one.
  readonly inviteExpiresAt: Date | undefined
  // The delivery `member_invite.delivery_id` names, while that row still exists.
  readonly inviteEmail?: InviteEmail
  // Whether the account has two factor on (spec 0014, AC-12).
  readonly twoFactorEnabled?: boolean
}

export type LeaderState =
  | {
      readonly kind: 'active'
      readonly memberId: string
      readonly email: string | undefined
      // Shown on the school page beside "Tilbakestill to-trinns" (spec 0014, AC-12).
      readonly twoFactorEnabled: boolean
    }
  | {
      readonly kind: 'invited'
      // The waiting member, for "Send ny lenke" and "Trekk tilbake" (AC-9).
      readonly memberId: string
      readonly email: string | undefined
      readonly expiry:
        | { readonly kind: 'until'; readonly at: Date }
        | { readonly kind: 'expired' }
        // A closed school shows no expiry: the link can never be accepted there.
        | { readonly kind: 'none' }
      // Only while the link still works (spec 0009, AC-14).
      readonly inviteEmail?: InviteEmail
    }
  | { readonly kind: 'none' }

// The leader column of the admin list (AC-4), over the school's `faglig_leder` rows only:
// an active one, else an invited one, else none. `no_login` and `deactivated` rows do not count.
export function leaderState(
  leaders: readonly LeaderRow[],
  schoolStatus: SchoolStatus,
  now: Date,
): LeaderState {
  const active = leaders.find((l) => l.status === 'active')
  if (active) {
    return {
      kind: 'active',
      memberId: active.memberId,
      email: active.email,
      twoFactorEnabled: active.twoFactorEnabled ?? false,
    }
  }
  const invited = leaders.find((l) => l.status === 'invited')
  if (!invited) return { kind: 'none' }
  const expiry =
    schoolStatus === 'closed'
      ? ({ kind: 'none' } as const)
      : invited.inviteExpiresAt &&
          inviteState({ expiresAt: invited.inviteExpiresAt }, now) === 'valid'
        ? ({ kind: 'until', at: invited.inviteExpiresAt } as const)
        : ({ kind: 'expired' } as const)
  return {
    kind: 'invited',
    memberId: invited.memberId,
    email: invited.email,
    expiry,
    ...(expiry.kind === 'until' && invited.inviteEmail
      ? { inviteEmail: invited.inviteEmail }
      : {}),
  }
}

export type CanInviteLeaderError =
  | 'school_closed'
  | 'dpa_missing'
  | 'faglig_leder_taken'
  | 'faglig_leder_invite_pending'
  | 'already_member'

// Whether the platform may invite the school's first faglig leder (AC-7). `existingMemberStatus`
// is the status of the invited account's member row in this school, if it has one; a `no_login`
// row has no account, so it never counts. The edge reads `leaders` under lockLeaderContext.
export function canInviteLeader(
  school: {
    readonly status: SchoolStatus
    readonly dpaSignedOn: string | undefined
  },
  leaders: Pick<LeaderContext, 'activeFagligLeders' | 'pendingLeaderInviteId'>,
  existingMemberStatus: MemberStatus | undefined,
): Result<void, CanInviteLeaderError> {
  if (school.status === 'closed') return err('school_closed')
  if (school.dpaSignedOn === undefined) return err('dpa_missing')
  if (leaders.activeFagligLeders > 0) return err('faglig_leder_taken')
  if (leaders.pendingLeaderInviteId !== undefined) {
    return err('faglig_leder_invite_pending')
  }
  if (
    existingMemberStatus !== undefined &&
    existingMemberStatus !== 'no_login'
  ) {
    return err('already_member')
  }
  return ok()
}
