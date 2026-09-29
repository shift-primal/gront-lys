import { err, ok, type Result } from '../result.ts'
import type { MemberRole, MemberStatus, SchoolStatus } from './values.ts'

export type SchoolAccessError = 'not_found' | 'paused'

export type SchoolAccess = 'full' | 'read_only'

// Every refusal except `paused` is `not_found`, so a denial never reveals that a school exists.
// A closed school stays readable for its active faglig leder (tof § 5-3 (4), § 5-11 (5)).
export function schoolAccess(
  school: { readonly status: SchoolStatus } | undefined,
  member:
    | {
        readonly role: MemberRole
        readonly status: MemberStatus
        readonly anonymisedAt: Date | undefined
      }
    | undefined,
): Result<{ readonly access: SchoolAccess }, SchoolAccessError> {
  if (!school || !member || member.anonymisedAt || member.status !== 'active') {
    return err('not_found')
  }
  if (school.status === 'closed') {
    return member.role === 'faglig_leder'
      ? ok({ access: 'read_only' })
      : err('not_found')
  }
  if (school.status === 'suspended') return err('paused')
  return ok({ access: 'full' })
}
