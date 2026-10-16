import { type Db, type Tx, withAccount } from '@gront-lys/db'
import type { z } from 'zod'
import { type StepUpRefusal, stepUpPending } from './step-up-gate'
import {
  type TwoFactorSetupRefusal,
  twoFactorSetupPending,
  twoFactorSetupRefusal,
} from './two-factor-gate'

// Server functions that run outside a school (the landing target, the school list, the session
// list) are built as (spec 0006, AC-14):
//
//   export const fn = createServerFn({ method: 'GET' })
//     .validator(accountInput(z.object({ … })))
//     .handler(accountHandler(async ({ tx, userId, sessionId, data }) => …, { requiresTwoFactor: true }))
//
// The handler runs inside `withAccount`, so RLS sees only the signed in account's own rows.
// `requiresTwoFactor` is required: true answers `two_factor_setup_required` to an account that
// must use two factor and has not set it up (spec 0014, AC-4). Only what such an account needs
// to get there says false: /konto, the setup, the landing target and sign out.

export type AccountRefusal =
  | {
      readonly ok: false
      readonly error: 'unauthenticated'
    }
  | TwoFactorSetupRefusal
  | StepUpRefusal

export type SignedIn = {
  readonly userId: string
  readonly sessionId: string
}

export type AccountDeps = {
  readonly db: Db
  // The Better Auth session behind this request, or none.
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly now?: () => Date
}

export type AccountHandlerContext<D> = {
  readonly tx: Tx
  readonly userId: string
  readonly sessionId: string
  readonly data: D
}

// Validates with Zod, like `schoolInput`, without the school slug.
export function accountInput<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
) {
  return schema
}

export async function runAccountAction<D, T>(
  deps: AccountDeps,
  input: {
    readonly data: D
    readonly requiresTwoFactor: boolean
    // A sensitive action: the session must be confirmed in the last 10 minutes (spec 0014, AC-8).
    readonly stepUp?: boolean
    readonly handler: (ctx: AccountHandlerContext<D>) => Promise<T>
  },
): Promise<T | AccountRefusal> {
  const signedIn = await deps.resolveSession()
  if (!signedIn) return { ok: false, error: 'unauthenticated' }
  return withAccount(
    deps.db,
    { userId: signedIn.userId },
    async (tx): Promise<T | AccountRefusal> => {
      if (
        input.requiresTwoFactor &&
        (await twoFactorSetupPending(tx, signedIn.userId))
      ) {
        return twoFactorSetupRefusal
      }
      if (input.stepUp) {
        const pending = await stepUpPending(tx, {
          ...signedIn,
          now: deps.now?.() ?? new Date(),
        })
        if (pending) return pending
      }
      return input.handler({ tx, ...signedIn, data: input.data })
    },
  )
}

let configured: AccountDeps | undefined

// For tests. The app builds its deps from the server context on first use.
export function configureAccountFns(deps: AccountDeps | undefined): void {
  configured = deps
}

export function accountHandler<D, T>(
  handler: (ctx: AccountHandlerContext<D>) => Promise<T>,
  options: { readonly requiresTwoFactor: boolean; readonly stepUp?: boolean },
) {
  return async ({ data }: { data: D }): Promise<T | AccountRefusal> => {
    const deps =
      configured ??
      (await import('#/features/auth/server')).serverContext().account
    return runAccountAction(deps, {
      data,
      handler,
      requiresTwoFactor: options.requiresTwoFactor,
      stepUp: options.stepUp,
    })
  }
}
