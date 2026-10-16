import { throttleVerdict, throttleWindowsMs } from '@gront-lys/core/auth'
import { countThrottle, type Db } from '@gront-lys/db'
import { z } from 'zod'
import { inviteTokenPattern } from '#/features/invite/token-pattern'
import type { SignedIn } from './account-fn'
import type { RequestFacts } from './invite-fn'

// The email change links' server function is built as (spec 0014, AC-10):
//
//   export const fn = createServerFn({ method: 'POST' })
//     .validator(emailLinkInput(z.object({})))
//     .handler(emailLinkHandler(async ({ data, session, facts, now }) => …))
//
// Allowed only in features/account/email-link.ts (the guard test checks it). A link is opened
// before, or without, any session: the token is the proof. The handler counts the call against
// the invite page's per IP limit, which both share, before the body runs. A session, when the
// browser has one, only decides which session stays when the email changes.

export type EmailLinkRefusal = {
  readonly ok: false
  readonly error: 'throttled'
  readonly retryAfterSeconds: number
}

export type EmailLinkDeps = {
  readonly db: Db
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly requestFacts: () => RequestFacts
  // The invite page's `rate_limit` key for an IP: a keyed hash, never the IP.
  readonly throttleKey: (ip: string | undefined) => string
  readonly now?: () => Date
}

export type EmailLinkContext<D> = {
  readonly data: D
  readonly db: Db
  readonly session: SignedIn | undefined
  readonly facts: RequestFacts
  readonly now: Date
}

// Every link function carries the token: 43 base64url characters, from the link's query.
export function emailLinkInput<Shape extends z.ZodRawShape>(
  schema: z.ZodObject<Shape>,
) {
  return schema.extend({ token: z.string().regex(inviteTokenPattern) })
}

export async function runEmailLinkAction<D, T>(
  deps: EmailLinkDeps,
  input: {
    readonly data: D
    readonly handler: (ctx: EmailLinkContext<D>) => Promise<T>
  },
): Promise<T | EmailLinkRefusal> {
  const now = deps.now?.() ?? new Date()
  const facts = deps.requestFacts()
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
  return input.handler({
    data: input.data,
    db: deps.db,
    session: await deps.resolveSession(),
    facts,
    now,
  })
}

let configured: EmailLinkDeps | undefined

// For tests. The app builds its deps from the server context on first use.
export function configureEmailLinkFns(deps: EmailLinkDeps | undefined): void {
  configured = deps
}

export function emailLinkHandler<D, T>(
  handler: (ctx: EmailLinkContext<D>) => Promise<T>,
) {
  return async ({ data }: { data: D }): Promise<T | EmailLinkRefusal> => {
    const deps =
      configured ??
      (await import('#/features/auth/server')).serverContext().emailLink
    return runEmailLinkAction(deps, { data, handler })
  }
}
