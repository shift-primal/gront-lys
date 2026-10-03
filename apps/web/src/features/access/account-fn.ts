import { type Db, type Tx, withAccount } from '@gront-lys/db'
import type { z } from 'zod'

// Server functions that run outside a school (the landing target, the school list, the session
// list) are built as (spec 0006, AC-14):
//
//   export const fn = createServerFn({ method: 'GET' })
//     .validator(accountInput(z.object({ … })))
//     .handler(accountHandler(async ({ tx, userId, sessionId, data }) => …))
//
// The handler runs inside `withAccount`, so RLS sees only the signed in account's own rows.

export type AccountRefusal = {
  readonly ok: false
  readonly error: 'unauthenticated'
}

export type SignedIn = {
  readonly userId: string
  readonly sessionId: string
}

export type AccountDeps = {
  readonly db: Db
  // The Better Auth session behind this request, or none.
  readonly resolveSession: () => Promise<SignedIn | undefined>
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
    readonly handler: (ctx: AccountHandlerContext<D>) => Promise<T>
  },
): Promise<T | AccountRefusal> {
  const signedIn = await deps.resolveSession()
  if (!signedIn) return { ok: false, error: 'unauthenticated' }
  return withAccount(deps.db, { userId: signedIn.userId }, (tx) =>
    input.handler({ tx, ...signedIn, data: input.data }),
  )
}

let configured: AccountDeps | undefined

// For tests. The app builds its deps from the server context on first use.
export function configureAccountFns(deps: AccountDeps | undefined): void {
  configured = deps
}

export function accountHandler<D, T>(
  handler: (ctx: AccountHandlerContext<D>) => Promise<T>,
) {
  return async ({ data }: { data: D }): Promise<T | AccountRefusal> => {
    const deps =
      configured ??
      (await import('#/features/auth/server')).serverContext().account
    return runAccountAction(deps, { data, handler })
  }
}
