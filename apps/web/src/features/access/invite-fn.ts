import { throttleVerdict, throttleWindowsMs } from '@gront-lys/core/auth'
import { err, type Result } from '@gront-lys/core/result'
import { inviteState } from '@gront-lys/core/tenancy'
import {
  countThrottle,
  type Db,
  findInviteByToken,
  type InviteLookup,
  inviteTokenHash,
  type Tx,
  withInvite,
} from '@gront-lys/db'
import type { z } from 'zod'
import { inviteTokenSchema } from '#/features/invite/token'
import type { SignedIn } from './account-fn'

// The invite page's server functions are built as (spec 0008, AC-3, AC-10):
//
//   export const fn = createServerFn({ method: 'POST' })
//     .validator(inviteInput(z.object({ … })))
//     .handler(inviteHandler(async ({ lookup, session, inTransaction, data }) => …))
//
// Allowed only in features/invite/ (the guard test checks it). The handler counts the call
// against the per IP limit, hashes the token, finds its link, and answers `invalid` or `expired`
// before the body runs. A session is optional. The body's writes go through `inTransaction`,
// which runs inside `withInvite` with the link's school and account.

export type InviteRefusal =
  | { readonly ok: false; readonly error: 'invalid' | 'expired' }
  | {
      readonly ok: false
      readonly error: 'throttled'
      readonly retryAfterSeconds: number
    }

export type RequestFacts = {
  readonly ipAddress?: string
  readonly userAgent?: string
}

export type InviteDeps = {
  readonly db: Db
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly requestFacts: () => RequestFacts
  // The `rate_limit` key for an IP: a keyed hash, never the IP.
  readonly throttleKey: (ip: string | undefined) => string
  readonly now?: () => Date
}

export type InviteHandlerContext<D> = {
  readonly data: D
  readonly tokenHash: string
  readonly lookup: InviteLookup
  readonly session: SignedIn | undefined
  readonly facts: RequestFacts
  readonly now: Date
  readonly inTransaction: <T, E>(
    fn: (tx: Tx) => Promise<Result<T, E>>,
  ) => Promise<Result<T, E>>
}

// Every invite function carries the token: 43 base64url characters, from the link's fragment.
export function inviteInput<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
) {
  return schema.extend({ token: inviteTokenSchema })
}

export async function runInviteAction<D extends { token: string }, T>(
  deps: InviteDeps,
  input: {
    readonly data: D
    readonly handler: (ctx: InviteHandlerContext<D>) => Promise<T>
  },
): Promise<T | InviteRefusal> {
  const now = deps.now?.() ?? new Date()
  const facts = deps.requestFacts()
  // One shared count for every invite function, in a fixed 60 second window.
  const verdict = throttleVerdict(
    'invite_ip',
    await countThrottle(deps.db, {
      key: deps.throttleKey(facts.ipAddress),
      windowMs: throttleWindowsMs.invite_ip,
      now: now.getTime(),
    }),
    now.getTime(),
  )
  if (verdict.refused) {
    return {
      ok: false,
      error: 'throttled',
      retryAfterSeconds: verdict.retryAfterSeconds,
    }
  }
  const tokenHash = inviteTokenHash(input.data.token)
  const lookup = await findInviteByToken(deps.db, { tokenHash })
  if (!lookup) return err('invalid')
  if (inviteState(lookup, now) === 'expired') return err('expired')
  const session = await deps.resolveSession()
  return input.handler({
    data: input.data,
    tokenHash,
    lookup,
    session,
    facts,
    now,
    inTransaction: (fn) =>
      withInvite(
        deps.db,
        { schoolId: lookup.schoolId, userId: lookup.userId },
        fn,
      ),
  })
}

let configured: InviteDeps | undefined

// For tests. The app builds its deps from the server context on first use.
export function configureInviteFns(deps: InviteDeps | undefined): void {
  configured = deps
}

export function inviteHandler<D extends { token: string }, T>(
  handler: (ctx: InviteHandlerContext<D>) => Promise<T>,
) {
  return async ({ data }: { data: D }): Promise<T | InviteRefusal> => {
    const deps =
      configured ??
      (await import('#/features/auth/server')).serverContext().invite
    return runInviteAction(deps, { data, handler })
  }
}
