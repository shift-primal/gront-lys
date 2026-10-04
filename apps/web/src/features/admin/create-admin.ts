import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import { displayNameSchema } from '@gront-lys/core/platform'
import { err, ok, type Result } from '@gront-lys/core/result'
import { createSystemAdmin, type Db, findAdminAccount } from '@gront-lys/db'
import { hashPassword } from 'better-auth/crypto'
import { z } from 'zod'
import type { BreachAnswer } from '#/features/auth/breach'

export type CreateAdminError =
  | 'invalid_email'
  | 'already_admin'
  | 'invalid_name'
  | 'not_confirmed'
  | 'too_short'
  | 'too_long'
  | 'breached'

// What the terminal asks (spec 0008, AC-1). The name only for a new account; the confirm only
// before an existing account's password is replaced.
export type AdminPrompts = {
  readonly name: () => Promise<string>
  readonly confirmReplace: () => Promise<boolean>
  readonly password: () => Promise<string>
}

const emailSchema = z.string().trim().max(254).pipe(z.email())

// `pnpm admin:create <email>` on the owner connection: an account that already is a system admin
// changes nothing; otherwise the password rules of spec 0006 AC-8 run before any write, then the
// account, password, admin row and both events land in one transaction.
export async function createAdmin(
  deps: {
    readonly owner: Db
    readonly checkBreached: (password: string) => Promise<BreachAnswer>
    readonly warn: (message: string) => void
    readonly ask: AdminPrompts
  },
  input: { readonly email: string },
): Promise<
  Result<
    { readonly created: boolean; readonly endedSessions: number },
    CreateAdminError
  >
> {
  const email = emailSchema.safeParse(input.email)
  if (!email.success) return err('invalid_email')
  const account = await findAdminAccount(deps.owner, { email: email.data })
  if (account.kind === 'existing' && account.isAdmin) {
    return err('already_admin')
  }
  let name: string | undefined
  if (account.kind === 'new') {
    const typed = displayNameSchema.safeParse(await deps.ask.name())
    if (!typed.success) return err('invalid_name')
    name = typed.data
  } else if (!(await deps.ask.confirmReplace())) {
    return err('not_confirmed')
  }
  const password = await deps.ask.password()
  if (password.length < minPasswordLength) return err('too_short')
  if (password.length > maxPasswordLength) return err('too_long')
  const answer = await deps.checkBreached(password)
  if (answer === 'breached') return err('breached')
  if (answer === 'unknown') {
    deps.warn('breach check gave no answer; password accepted')
  }
  const made = await createSystemAdmin(deps.owner, {
    email: email.data,
    name,
    hash: await hashPassword(password),
  })
  if (!made.ok) {
    // Another run made this account an admin between the read and the write.
    if (made.error === 'already_admin') return err('already_admin')
    return err('invalid_name')
  }
  return ok({
    created: made.value.created,
    endedSessions: made.value.endedSessions,
  })
}
