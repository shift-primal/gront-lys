import { err, ok, type Result } from '../result.ts'
import type { MemberStatus, SchoolStatus } from './values.ts'

export type SchoolAccessError = 'not_found' | 'paused'

// Every refusal except `paused` is `not_found`, so a denial never reveals that a school exists.
export function schoolAccess(
  school: { readonly status: SchoolStatus } | undefined,
  member:
    | {
        readonly status: MemberStatus
        readonly anonymisedAt: Date | undefined
      }
    | undefined,
): Result<undefined, SchoolAccessError> {
  if (!school || school.status === 'closed') return err('not_found')
  if (!member || member.anonymisedAt || member.status !== 'active') {
    return err('not_found')
  }
  if (school.status === 'suspended') return err('paused')
  return ok()
}
