import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import { err, ok, type Result } from '@gront-lys/core/result'
import { type Db, findUserIdByEmail, replacePassword } from '@gront-lys/db'
import { hashPassword } from 'better-auth/crypto'
import type { BreachAnswer } from './breach'

export type SetPasswordError =
  | 'unknown_account'
  | 'too_short'
  | 'too_long'
  | 'breached'

// Sets a password the way spec 0006, AC-9 describes: the AC-8 rules, then a new credential,
// every session ended and `password_set` recorded. An unknown email changes nothing. Its
// command, `auth:set-password`, was removed by spec 0012 (AC-18); nothing calls this yet.
export async function setPassword(
  deps: {
    readonly db: Db
    readonly checkBreached: (password: string) => Promise<BreachAnswer>
    readonly warn: (message: string) => void
  },
  input: { readonly email: string; readonly password: string },
): Promise<Result<{ readonly endedSessions: number }, SetPasswordError>> {
  if (input.password.length < minPasswordLength) return err('too_short')
  if (input.password.length > maxPasswordLength) return err('too_long')
  const userId = await findUserIdByEmail(deps.db, input.email)
  if (!userId) return err('unknown_account')
  const answer = await deps.checkBreached(input.password)
  if (answer === 'breached') return err('breached')
  if (answer === 'unknown') {
    deps.warn('breach check gave no answer; password accepted')
  }
  const endedSessions = await replacePassword(deps.db, {
    userId,
    hash: await hashPassword(input.password),
  })
  return ok({ endedSessions })
}
