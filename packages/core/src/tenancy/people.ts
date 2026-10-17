import { z } from 'zod'
import { inviteEmailSchema } from '../platform/forms.ts'
import { err, ok, type Result } from '../result.ts'
import { type InviteEmail, inviteState } from './invite.ts'
import {
  assignableRoleSchema,
  type MemberRole,
  type MemberStatus,
  type SchoolStatus,
} from './values.ts'

// The people page's rules (spec 0010): who may be invited, what each row offers, and what its
// status column says. Pure: the edge reads the rows under the school lock.

const name = z.string().trim().min(1).max(120)

// "Inviter person" (AC-3), shared by the browser form and the server validator. No words: the
// web app maps each issue to a message.
export const inviteMemberForm = z.object({
  givenName: name,
  familyName: name,
  email: inviteEmailSchema,
  role: assignableRoleSchema,
})

export type InviteMemberForm = z.infer<typeof inviteMemberForm>

export type InviteMemberError = 'already_member' | 'member_deactivated'

// Whether the leader may invite an email (AC-3). `existingStatus` is the status of the found
// account's member in this school, if it has one. A `no_login` row has no account, so it never
// counts here; the edge reuses it instead.
export function canInviteMember(
  existingStatus: MemberStatus | undefined,
): Result<void, InviteMemberError> {
  if (existingStatus === 'active' || existingStatus === 'invited') {
    return err('already_member')
  }
  if (existingStatus === 'deactivated') return err('member_deactivated')
  return ok()
}

export const personActions = [
  'resend',
  'copyLink',
  'withdraw',
  'deactivate',
  'reactivate',
  'changeRole',
  'sendReset',
  // Spec 0014, AC-11: only for an active account with two factor on.
  'resetTwoFactor',
] as const

export type PersonAction = (typeof personActions)[number]

export type PersonTarget = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly userId: string | undefined
  // Whether the member's account has two factor on (spec 0014, AC-11); unknown counts as off.
  readonly twoFactorEnabled?: boolean
}

// The actions one row offers (AC-5, AC-9 to AC-13). Nothing on the actor's own row, on any
// faglig leder, or in a closed school. Expired invites offer the same as live ones.
export function memberActions(
  target: PersonTarget,
  actorMemberId: string,
  schoolStatus: SchoolStatus,
): readonly PersonAction[] {
  if (
    schoolStatus !== 'active' ||
    target.id === actorMemberId ||
    target.role === 'faglig_leder'
  ) {
    return []
  }
  switch (target.status) {
    case 'invited':
      return ['resend', 'copyLink', 'withdraw']
    case 'active':
      if (target.userId === undefined) return ['changeRole', 'deactivate']
      return target.twoFactorEnabled
        ? ['changeRole', 'sendReset', 'resetTwoFactor', 'deactivate']
        : ['changeRole', 'sendReset', 'deactivate']
    case 'no_login':
      return ['changeRole', 'deactivate']
    case 'deactivated':
      return target.userId === undefined ? [] : ['reactivate']
  }
}

export type PersonState =
  | { readonly kind: 'active' | 'deactivated' | 'no_login' }
  | {
      readonly kind: 'invited'
      readonly expiry:
        | { readonly kind: 'until'; readonly at: Date }
        | { readonly kind: 'expired' }
      // Only while the link still works (AC-6).
      readonly inviteEmail?: InviteEmail
    }

// The status column of one row (AC-1, AC-6). An `invited` member always has an invite row
// (accept and withdraw remove both together); one without is shown as expired.
export function personState(
  status: MemberStatus,
  invite: { readonly expiresAt: Date } | undefined,
  inviteEmail: InviteEmail | undefined,
  now: Date,
): PersonState {
  if (status !== 'invited') return { kind: status }
  if (!invite || inviteState(invite, now) === 'expired') {
    return { kind: 'invited', expiry: { kind: 'expired' } }
  }
  return {
    kind: 'invited',
    expiry: { kind: 'until', at: invite.expiresAt },
    ...(inviteEmail ? { inviteEmail } : {}),
  }
}
