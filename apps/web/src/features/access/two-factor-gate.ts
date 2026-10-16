import { twoFactorRequired } from '@gront-lys/core/auth'
import { accountSecurityFacts, type Tx } from '@gront-lys/db'

// The answer every school and platform function, and every account function that asks for it,
// gives an account that must use two factor and has not set it up (spec 0014, AC-4).
export const twoFactorSetupRefusal = {
  ok: false,
  error: 'two_factor_setup_required',
} as const

export type TwoFactorSetupRefusal = typeof twoFactorSetupRefusal

// Read on every call, so a leader made later is asked at the next page. `tx` must carry the
// account's context (`withAccount` or `withSchool`).
export async function twoFactorSetupPending(
  tx: Tx,
  userId: string,
): Promise<boolean> {
  const facts = await accountSecurityFacts(tx, { userId })
  return twoFactorRequired(facts) && !facts.twoFactorEnabled
}
