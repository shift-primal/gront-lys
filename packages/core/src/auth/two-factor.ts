import { err, ok, type Result } from '../result.ts'
import { stepUpWindowMs } from './values.ts'

// Two factor is required for a system admin and for the active faglig leder of any school,
// paused or closed schools included (spec 0014, AC-4). A deactivated leader does not count.
export function twoFactorRequired(facts: {
  readonly isSystemAdmin: boolean
  readonly leaderSchoolCount: number
}): boolean {
  return facts.isSystemAdmin || facts.leaderSchoolCount > 0
}

// A session confirmed within the last 10 minutes may run a sensitive action (AC-7). The
// boundary itself is already too old.
export function stepUpFresh(confirmedAt: Date | undefined, now: Date): boolean {
  if (!confirmedAt) return false
  const age = now.getTime() - confirmedAt.getTime()
  return age >= 0 && age < stepUpWindowMs
}

export type TwoFactorResetTarget = {
  readonly memberId: string
  readonly role: string
  readonly status: string
  readonly userId: string | undefined
  readonly twoFactorEnabled: boolean
}

export type TwoFactorResetRefusal =
  | 'not_allowed'
  | 'account_protected'
  | 'not_enabled'

// Whether a faglig leder may reset this member's two factor (AC-11): never their own row or a
// leader's row, never an account that is a system admin or leads any school, and only an active
// member whose account has two factor on.
export function canResetTwoFactor(input: {
  readonly actorMemberId: string
  readonly target: TwoFactorResetTarget
  readonly targetProtected: boolean
}): Result<void, TwoFactorResetRefusal> {
  const { target } = input
  if (target.memberId === input.actorMemberId) return err('not_allowed')
  if (target.role === 'faglig_leder') return err('not_allowed')
  if (target.status !== 'active' || !target.userId) return err('not_allowed')
  if (input.targetProtected) return err('account_protected')
  if (!target.twoFactorEnabled) return err('not_enabled')
  return ok()
}
