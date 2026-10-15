import { stepUpFresh } from '@gront-lys/core/auth'
import { sessionConfirmedAt, type Tx, twoFactorEnabled } from '@gront-lys/db'

// The answer a sensitive action gives on a session not confirmed in the last 10 minutes (spec
// 0014, AC-7, AC-8). `twoFactor` tells the browser which field to ask for: the six digit code
// when the account has two factor on, else the password.
export type StepUpRefusal = {
  readonly ok: false
  readonly error: 'step_up_required'
  readonly twoFactor: boolean
}

// Checked after the permission check and before the handler, so a refused call writes nothing.
// `tx` may be on the app or the platform role; both read `session.confirmed_at` and
// `user.two_factor_enabled`.
export async function stepUpPending(
  tx: Tx,
  input: {
    readonly sessionId: string
    readonly userId: string
    readonly now: Date
  },
): Promise<StepUpRefusal | undefined> {
  const confirmedAt = await sessionConfirmedAt(tx, {
    sessionId: input.sessionId,
  })
  if (stepUpFresh(confirmedAt, input.now)) return undefined
  return {
    ok: false,
    error: 'step_up_required',
    twoFactor: await twoFactorEnabled(tx, { userId: input.userId }),
  }
}
