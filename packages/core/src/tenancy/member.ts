import { err, ok, type Result } from '../result.ts'
import type { MemberRole, MemberStatus } from './values.ts'

export type MemberState = {
  readonly status: MemberStatus
  readonly userId: string | undefined
  readonly anonymisedAt: Date | undefined
}

export type MemberAction =
  | { readonly kind: 'invite'; readonly userId: string }
  | { readonly kind: 'accept' }
  | { readonly kind: 'revoke' }
  | { readonly kind: 'deactivate' }
  | { readonly kind: 'reactivate' }
  | { readonly kind: 'anonymise' }

// The columns to write. `undefined` for userId, names or anonymisedAt means "set to null".
export type MemberChange =
  | { readonly status: MemberStatus; readonly userId?: string | undefined }
  | {
      readonly status: 'deactivated'
      readonly userId: undefined
      readonly givenName: undefined
      readonly familyName: undefined
      readonly anonymisedAt: Date
    }

export function memberTransition(
  member: MemberState,
  action: MemberAction,
  now: Date,
): Result<MemberChange, 'invalid_transition'> {
  if (member.anonymisedAt) return err('invalid_transition')
  switch (action.kind) {
    case 'invite':
      return member.status === 'no_login'
        ? ok({ status: 'invited', userId: action.userId })
        : err('invalid_transition')
    case 'accept':
      return member.status === 'invited'
        ? ok({ status: 'active' })
        : err('invalid_transition')
    case 'revoke':
      return member.status === 'invited'
        ? ok({ status: 'no_login', userId: undefined })
        : err('invalid_transition')
    case 'deactivate':
      return member.status === 'active'
        ? ok({ status: 'deactivated' })
        : err('invalid_transition')
    case 'reactivate':
      return member.status === 'deactivated' && member.userId
        ? ok({ status: 'active' })
        : err('invalid_transition')
    case 'anonymise':
      return ok({
        status: 'deactivated',
        userId: undefined,
        givenName: undefined,
        familyName: undefined,
        anonymisedAt: now,
      })
  }
}

export function canHaveTeacherProfile(role: MemberRole): boolean {
  return role !== 'office'
}
