import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createHMAC } from '@better-auth/utils/hmac'
import { clientIpEnvSchema, parseEnv } from '@gront-lys/config/env'
import {
  codeStepSeconds,
  maxPasswordLength,
  minPasswordLength,
  sessionExpiresInSeconds,
  sessionUpdateAgeSeconds,
  stepUpFresh,
  throttleVerdict,
  throttleWindowsMs,
  trustedBrowserDays,
} from '@gront-lys/core/auth'
import {
  type AccountEventInput,
  accountEmail,
  cancelEmailChange,
  clearThrottle,
  confirmSession,
  countThrottle,
  type Db,
  deleteResetTokensForEmail,
  endAccountSessions,
  findUserIdByEmail,
  forgetTrustedBrowsers,
  markEmailVerified,
  queueEmail,
  recordAccountEvents,
} from '@gront-lys/db'
import {
  authCredential,
  rateLimit,
  session,
  twoFactor as twoFactorTable,
  user,
  verification,
} from '@gront-lys/db/schema'
import { type BetterAuthPlugin, betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import {
  APIError,
  createAuthMiddleware,
  getIP,
  getSessionFromCtx,
  isAPIError,
} from 'better-auth/api'
import { twoFactor } from 'better-auth/plugins/two-factor'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { type BreachAnswer, checkBreached } from './breach'
import {
  codeThrottleKeys,
  passwordCheckThrottleKey,
  type ThrottleHasher,
  throttleHasher,
} from './throttle-keys'

type Level = 'debug' | 'info' | 'warn' | 'error'

export type AuthDeps = {
  readonly db: Db
  readonly secret: string
  // The public origin (BETTER_AUTH_URL): links, cookies and the trusted origin for CSRF.
  readonly baseURL: string
  // Secure cookies everywhere but local dev (AC-1).
  readonly secureCookies: boolean
  readonly logger: Record<Level, (fields: object, message: string) => void>
  // An event write that fails never fails the sign in; it goes to Sentry (spec 0006, tradeoffs).
  readonly reportError: (error: unknown) => void
  // A Sentry warning with no password, hash or email in it (AC-8).
  readonly reportWarning: (message: string) => void
  readonly checkBreached?: (password: string) => Promise<BreachAnswer>
  readonly now?: () => number
  // Work kept off the response path, so a known and an unknown email answer equally fast. Each
  // piece catches its own errors. Tests pass a collector to wait for it; the server lets it run.
  readonly runInBackground?: (work: Promise<void>) => void
}

// The Better Auth endpoints the app answers, exactly ten (spec 0006 AC-17, spec 0014 AC-16);
// the `/api/auth/$` route 404s the rest.
export const allowedAuthPaths: readonly string[] = [
  '/sign-in/email',
  '/sign-out',
  '/request-password-reset',
  '/reset-password',
  '/two-factor/enable',
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/two-factor/disable',
  '/two-factor/generate-backup-codes',
  '/change-password',
]

// The paths that ask for the password on a signed in session (spec 0014, AC-5, AC-9). Each needs
// a code step up when two factor is on, and their wrong passwords share one count per account.
const passwordPaths: readonly string[] = [
  '/two-factor/enable',
  '/two-factor/disable',
  '/two-factor/generate-backup-codes',
  '/change-password',
]

// A sensitive Better Auth call on a session not confirmed in the last 10 minutes (AC-7): the
// browser asks "Bekreft at det er deg" and sends the call once more.
export type StepUpNeeded = {
  readonly code: 'STEP_UP_REQUIRED'
  readonly twoFactor: boolean
}

export type PasswordThrottled = {
  readonly code: 'PASSWORD_THROTTLED'
  readonly retryAfterSeconds: number
}

// The code step's two paths: with a two factor cookie they finish a sign in, with a session they
// finish the setup (spec 0014, AC-1, AC-3).
const codePaths: readonly string[] = [
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
]

export type TwoFactorAlreadyOn = { readonly code: 'TWO_FACTOR_ALREADY_ON' }

// The code step's own lock (AC-3): one IP's or every IP's wrong codes for this account.
export type CodeLocked = {
  readonly code: 'CODE_LOCKED'
  readonly retryAfterSeconds: number
}

export type EmailThrottled = {
  readonly code: 'EMAIL_THROTTLED'
  readonly retryAfterSeconds: number
}

type RequestFacts = { ipAddress?: string; userAgent?: string }

const resetPrefix = 'reset-password:'

// A reset token is stored only as a hash, so a database read leaks no live link. The prefix
// stays readable, so earlier tokens of an account can still be found and deleted (AC-7).
export function storedResetIdentifier(identifier: string): string {
  return identifier.startsWith(resetPrefix)
    ? `${resetPrefix}${createHash('sha256').update(identifier).digest('hex')}`
    : identifier
}

// The same answer whatever the email, also when the per account cap stops the email (AC-7).
const resetRequested = {
  status: true,
  message:
    'If this email exists in our system, check your email for the reset link',
}

export function createAuth(deps: AuthDeps) {
  const now = deps.now ?? Date.now
  const keysFor: ThrottleHasher = throttleHasher(deps.secret)
  const breached = deps.checkBreached ?? checkBreached
  const background =
    deps.runInBackground ??
    ((work: Promise<void>) => {
      void work
    })

  // Runs `work` off the response path; a failure goes to the log (ids only) and Sentry.
  function later(event: string, work: () => Promise<void>): void {
    background(
      work().catch((error: unknown) => {
        deps.logger.error({ event }, event)
        deps.reportError(error)
      }),
    )
  }

  async function record(events: readonly AccountEventInput[]): Promise<void> {
    try {
      await recordAccountEvents(deps.db, events)
    } catch (error) {
      deps.logger.error(
        { event: 'account_event_failed', kinds: events.map((e) => e.kind) },
        'account_event_failed',
      )
      deps.reportError(error)
    }
  }

  // Counts the attempt atomically, before the password is checked (AC-3). The email wide key
  // counts only attempts the email and IP key let through, so one IP adds at most 10 to it per
  // window and cannot lock the email out for every other IP.
  // A remembered browser (AC-6) skips the email wide key, so nobody can lock its owner out by
  // guessing from elsewhere; the email and IP key still counts.
  async function countSignIn(
    email: string,
    ip: string | undefined,
    remembered: boolean,
  ) {
    const keys = keysFor(email, ip)
    const at = now()
    const count = async (kind: 'email_ip' | 'email') =>
      throttleVerdict(
        kind,
        await countThrottle(deps.db, {
          key: keys[kind],
          windowMs: throttleWindowsMs[kind],
          now: at,
        }),
        at,
      )
    const byIp = await count('email_ip')
    if (byIp.refused || remembered) return [byIp]
    return [byIp, await count('email')]
  }

  // Whether this browser is remembered for the account the email belongs to (AC-6): its signed
  // `trust_device` cookie (`<hmac>!<identifier>`, the HMAC over `<user id>!<identifier>` with
  // the secret, as the plugin makes it) matches that account, and a live `verification` row
  // with that identifier names it. Both lookups run on every attempt, known email or not.
  async function rememberedBrowser(
    ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
    email: string,
  ): Promise<boolean> {
    const userId = await findUserIdByEmail(deps.db, email)
    const cookie = ctx.context.createAuthCookie('trust_device')
    const value = await ctx.getSignedCookie(cookie.name, ctx.context.secret)
    if (!value) return false
    const [token, identifier] = value.split('!')
    if (!token || !identifier) return false
    const [expected, found] = await Promise.all([
      createHMAC('SHA-256', 'base64urlnopad').sign(
        ctx.context.secret,
        `${userId ?? ''}!${identifier}`,
      ),
      ctx.context.internalAdapter.findVerificationValue(identifier),
    ])
    return (
      userId !== undefined &&
      sameText(token, expected) &&
      found?.value === userId &&
      found.expiresAt.getTime() > now()
    )
  }

  // The password paths' per session count (review), counted before Better Auth checks the
  // password and cleared when it passes, so only wrong ones add up.
  const passwordCheckKey = passwordCheckThrottleKey(deps.secret)

  // The code step's two counts (spec 0014, AC-3).
  const codeKeysFor = codeThrottleKeys(deps.secret)

  // Counts a code attempt before the plugin checks it, like `countSignIn`: the account wide key
  // counts only attempts the account and IP key let through, so one IP adds at most 10 to it per
  // window and cannot lock the owner's own IP out. Cleared when a code passes.
  async function countCode(userId: string, ip: string | undefined) {
    const keys = codeKeysFor(userId, ip)
    const at = now()
    const count = async (kind: 'code_ip' | 'code') =>
      throttleVerdict(
        kind,
        await countThrottle(deps.db, {
          key: keys[kind],
          windowMs: throttleWindowsMs[kind],
          now: at,
        }),
        at,
      )
    const byIp = await count('code_ip')
    if (byIp.refused) return [byIp]
    return [byIp, await count('code')]
  }

  // The first refusal in a window warns the owner (AC-3, AC-15): someone has the password.
  async function codeLocked(userId: string, facts: RequestFacts) {
    const email = await accountEmail(deps.db, { userId })
    await record([
      { userId, kind: 'sign_in_failed', reason: 'code_locked', ...facts },
    ])
    if (!email) return
    await queueEmail(deps.db, {
      deliveryId: randomUUID(),
      to: email,
      template: 'code_step_locked',
      fields: {},
      userId,
    })
  }

  // What the before hook saw on a password path, for its after hook.
  const passwordSeen = new WeakMap<
    object,
    {
      readonly userId: string
      readonly key: string
      readonly confirmedAt: Date | undefined
    }
  >()

  async function recordForEmail(
    email: string,
    event: Omit<AccountEventInput, 'userId'>,
  ): Promise<void> {
    const userId = await findUserIdByEmail(deps.db, email)
    if (userId) {
      await record([{ ...event, userId }])
      return
    }
    // No account: one log line, never the email, and no row (AC-11).
    deps.logger.info(
      { event: 'sign_in_failed_unknown_account', reason: event.reason },
      'sign_in_failed_unknown_account',
    )
  }

  const before = createAuthMiddleware(async (ctx) => {
    if (ctx.path === '/sign-in/email') {
      const email = emailOf(ctx.body)
      if (!email) return
      const facts = requestFacts(
        ctx.request ?? ctx.headers,
        ctx.context.options,
      )
      const verdicts = await countSignIn(
        email,
        facts.ipAddress,
        await rememberedBrowser(ctx, email),
      )
      const refusals = verdicts.flatMap((v) => (v.refused ? [v] : []))
      if (refusals.length === 0) return
      if (refusals.some((v) => v.first)) {
        later('sign_in_failed_record_failed', () =>
          recordForEmail(email, {
            kind: 'sign_in_failed',
            reason: 'throttled',
            ...facts,
          }),
        )
      }
      const body: EmailThrottled = {
        code: 'EMAIL_THROTTLED',
        retryAfterSeconds: Math.max(
          ...refusals.map((v) => v.retryAfterSeconds),
        ),
      }
      throw new APIError('TOO_MANY_REQUESTS', { ...body, message: body.code })
    }

    if (ctx.path === '/request-password-reset') {
      const email = emailOf(ctx.body)
      if (!email) return
      // At most 3 reset emails an hour per account, counted per email from all IPs (AC-7).
      const at = now()
      const counted = await countThrottle(deps.db, {
        key: keysFor(email, undefined).reset_email,
        windowMs: throttleWindowsMs.reset_email,
        now: at,
      })
      if (throttleVerdict('reset_email', counted, at).refused) {
        return ctx.json(resetRequested)
      }
      await deleteResetTokensForEmail(deps.db, email)
      return
    }

    if (ctx.path === '/reset-password') {
      const body = ctx.body as
        | { newPassword?: unknown; token?: unknown }
        | undefined
      const password = body?.newPassword
      if (
        typeof password !== 'string' ||
        password.length < minPasswordLength ||
        password.length > maxPasswordLength
      ) {
        return
      }
      // Only a live token earns the outside breach check; Better Auth answers INVALID_TOKEN for
      // the rest. The lookup does not use the token up.
      const token = body?.token ?? ctx.query?.token
      if (typeof token !== 'string' || token === '') return
      const found = await ctx.context.internalAdapter.findVerificationValue(
        `reset-password:${token}`,
      )
      if (!found || found.expiresAt.getTime() < now()) return
      const answer = await breached(password)
      if (answer === 'breached') {
        throw new APIError('BAD_REQUEST', {
          code: 'PASSWORD_BREACHED',
          message: 'PASSWORD_BREACHED',
        })
      }
      if (answer === 'unknown') {
        deps.reportWarning('breach check gave no answer; password accepted')
      }
      return
    }

    if (passwordPaths.includes(ctx.path ?? '')) {
      const current = await getSessionFromCtx(ctx)
      // Better Auth answers 401 itself; a password change never runs, nor checks a breach,
      // without a session (AC-9).
      if (!current) {
        if (ctx.path === '/change-password') {
          throw new APIError('UNAUTHORIZED', {
            code: 'UNAUTHORIZED',
            message: 'UNAUTHORIZED',
          })
        }
        return
      }
      // With two factor on, the password alone is not enough: the session needs a code step up
      // too, so a stolen session plus a leaked password cannot swap the app (AC-5, AC-9).
      if (
        current.user.twoFactorEnabled &&
        !stepUpFresh(confirmedAtOf(current.session), new Date(now()))
      ) {
        const body: StepUpNeeded = { code: 'STEP_UP_REQUIRED', twoFactor: true }
        throw new APIError('FORBIDDEN', { ...body, message: body.code })
      }
      const key = passwordCheckKey(current.session.id)
      const at = now()
      const verdict = throttleVerdict(
        'password_check',
        await countThrottle(deps.db, {
          key,
          windowMs: throttleWindowsMs.password_check,
          now: at,
        }),
        at,
      )
      if (verdict.refused) {
        const body: PasswordThrottled = {
          code: 'PASSWORD_THROTTLED',
          retryAfterSeconds: verdict.retryAfterSeconds,
        }
        throw new APIError('TOO_MANY_REQUESTS', { ...body, message: body.code })
      }
      const request = ctx.request ?? ctx.headers
      if (request) {
        passwordSeen.set(request, {
          userId: current.user.id,
          key,
          confirmedAt: confirmedAtOf(current.session),
        })
      }
      if (ctx.path !== '/change-password') return

      const body = (ctx.body ?? {}) as { newPassword?: unknown }
      const password = body.newPassword
      if (
        typeof password === 'string' &&
        password.length >= minPasswordLength &&
        password.length <= maxPasswordLength
      ) {
        const answer = await breached(password)
        if (answer === 'breached') {
          throw new APIError('BAD_REQUEST', {
            code: 'PASSWORD_BREACHED',
            message: 'PASSWORD_BREACHED',
          })
        }
        if (answer === 'unknown') {
          deps.reportWarning('breach check gave no answer; password accepted')
        }
      }
      // Every other session ends, whatever the browser sent (AC-9).
      return { context: { body: { ...ctx.body, revokeOtherSessions: true } } }
    }

    if (ctx.path === '/sign-out') {
      const current = await getSessionFromCtx(ctx)
      if (!current) return
      await record([
        {
          userId: current.user.id,
          kind: 'sign_out',
          sessionId: current.session.id,
          ...requestFacts(ctx.request ?? ctx.headers, ctx.context.options),
        },
      ])
    }
  })

  // A real session reached the browser (spec 0006 AC-1, spec 0014 AC-13): one `sign_in` row,
  // the session counts as confirmed (AC-7), and both throttle counts for the email clear (AC-3).
  async function signedIn(
    created: { session: { id: string; userId: string } },
    email: string,
    facts: RequestFacts,
  ): Promise<void> {
    await record([
      {
        userId: created.session.userId,
        kind: 'sign_in',
        sessionId: created.session.id,
        ...facts,
      },
    ])
    const keys = keysFor(email, facts.ipAddress)
    try {
      await confirmSession(deps.db, {
        sessionId: created.session.id,
        at: new Date(now()),
      })
      await clearThrottle(deps.db, [keys.email_ip, keys.email])
    } catch (error) {
      // A failed write never turns a good sign in into a 500 (spec 0006, tradeoffs); an
      // unconfirmed session only asks for a step up sooner.
      deps.logger.error(
        { event: 'sign_in_after_failed' },
        'sign_in_after_failed',
      )
      deps.reportError(error)
    }
  }

  // What the before hook saw on a code path, for its after hook: whether a session came with the
  // request (the setup) and, without one, whose code step the two factor cookie names.
  const seen = new WeakMap<object, { signedIn: boolean; codeUserId?: string }>()

  // Our sign in after logic, as a plugin listed after `twoFactor()`: Better Auth runs `hooks.after`
  // before plugin hooks, and only here is the plugin's answer (a session or the code step) final.
  const signInSteps = {
    id: 'gront-lys-sign-in',
    hooks: {
      before: [
        {
          matcher: (context) => codePaths.includes(context.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            // The plugin's `disableSession` spends a recovery code and answers with the account
            // but makes no session, which our after hook would let through untouched. Our pages
            // never send it, so it is refused (review).
            if (
              (ctx.body as { disableSession?: unknown } | undefined)
                ?.disableSession
            ) {
              throw new APIError('BAD_REQUEST', {
                code: 'DISABLE_SESSION_NOT_ALLOWED',
                message: 'DISABLE_SESSION_NOT_ALLOWED',
              })
            }
            const current = await getSessionFromCtx(ctx)
            // With a session these paths serve only the pending setup; the plugin does not lock
            // them out, so a stolen session could guess codes forever (spec 0014, cross check).
            if (current?.user.twoFactorEnabled) {
              const body: TwoFactorAlreadyOn = { code: 'TWO_FACTOR_ALREADY_ON' }
              throw new APIError('FORBIDDEN', { ...body, message: body.code })
            }
            let codeUserId: string | undefined
            if (!current) {
              const cookie = ctx.context.createAuthCookie('two_factor')
              const identifier = await ctx.getSignedCookie(
                cookie.name,
                ctx.context.secret,
              )
              if (identifier) {
                const found =
                  await ctx.context.internalAdapter.findVerificationValue(
                    identifier,
                  )
                codeUserId = found?.value
              }
              if (codeUserId) {
                const facts = requestFacts(
                  ctx.request ?? ctx.headers,
                  ctx.context.options,
                )
                const verdicts = await countCode(codeUserId, facts.ipAddress)
                const refusals = verdicts.flatMap((v) => (v.refused ? [v] : []))
                if (refusals.length > 0) {
                  if (refusals.some((v) => v.first)) {
                    const userId = codeUserId
                    later('code_locked_record_failed', () =>
                      codeLocked(userId, facts),
                    )
                  }
                  const body: CodeLocked = {
                    code: 'CODE_LOCKED',
                    retryAfterSeconds: Math.max(
                      ...refusals.map((v) => v.retryAfterSeconds),
                    ),
                  }
                  throw new APIError('TOO_MANY_REQUESTS', {
                    ...body,
                    message: body.code,
                  })
                }
              }
            }
            const key = ctx.request ?? ctx.headers
            if (key) seen.set(key, { signedIn: current !== null, codeUserId })
          }),
        },
      ],
      after: [
        {
          matcher: (context) =>
            context.path === '/sign-in/email' ||
            codePaths.includes(context.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const facts = requestFacts(
              ctx.request ?? ctx.headers,
              ctx.context.options,
            )
            const returned = ctx.context.returned
            const created = ctx.context.newSession

            if (ctx.path === '/sign-in/email') {
              const email = emailOf(ctx.body)
              if (!email) return
              if (isAPIError(returned)) {
                if (returned.statusCode === 401) {
                  // Off the response path: only a real account gets a row, and that must not show
                  // in timing.
                  later('sign_in_failed_record_failed', () =>
                    recordForEmail(email, {
                      kind: 'sign_in_failed',
                      reason: 'wrong_password',
                      ...facts,
                    }),
                  )
                }
                return
              }
              // No session: the plugin answered with the code step, which the browser reads.
              if (!created) return
              await signedIn(created, email, facts)
              // The body loses the session token: it reaches the browser only as the httpOnly
              // cookie (spec 0006, AC-17).
              return ctx.json({ ok: true })
            }

            const key = ctx.request ?? ctx.headers
            const before = key ? seen.get(key) : undefined
            if (before?.signedIn) {
              // The setup's code (AC-1). Better Auth swapped the session for a new one, which
              // keeps the old `confirmed_at` (AC-7); it is no sign in.
              if (isAPIError(returned)) return
              if (created && ctx.path === '/two-factor/verify-totp') {
                await record([
                  {
                    userId: created.session.userId,
                    kind: 'two_factor_enabled',
                    sessionId: created.session.id,
                    ...facts,
                  },
                ])
                // Every session made before had only the password behind it (AC-1, review).
                await deps.db.transaction((tx) =>
                  endAccountSessions(tx, {
                    userId: created.session.userId,
                    currentSessionId: created.session.id,
                    ipAddress: facts.ipAddress,
                    userAgent: facts.userAgent,
                  }),
                )
              }
              return ctx.json({ ok: true })
            }

            // The sign in code step (AC-3).
            if (isAPIError(returned)) {
              const code = (returned.body as { code?: unknown } | undefined)
                ?.code
              const userId = before?.codeUserId
              if (!userId) return
              if (code === 'INVALID_CODE' || code === 'INVALID_BACKUP_CODE') {
                await record([
                  {
                    userId,
                    kind: 'sign_in_failed',
                    reason: 'wrong_code',
                    ...facts,
                  },
                ])
              }
              return
            }
            if (!created) return
            const ip = requestFacts(
              ctx.request ?? ctx.headers,
              ctx.context.options,
            ).ipAddress
            const codeKeys = codeKeysFor(created.session.userId, ip)
            await clearThrottle(deps.db, [codeKeys.code_ip, codeKeys.code])
            if (ctx.path === '/two-factor/verify-backup-code') {
              await record([
                {
                  userId: created.session.userId,
                  kind: 'backup_code_used',
                  sessionId: created.session.id,
                  ...facts,
                },
              ])
            }
            await signedIn(created, created.user.email, facts)
            return ctx.json({ ok: true })
          }),
        },
        {
          // The password paths' outcome (spec 0014, AC-5, AC-6, AC-9, AC-13).
          matcher: (context) => passwordPaths.includes(context.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const key = ctx.request ?? ctx.headers
            const before = key ? passwordSeen.get(key) : undefined
            if (!before || isAPIError(ctx.context.returned)) return
            const facts = requestFacts(
              ctx.request ?? ctx.headers,
              ctx.context.options,
            )
            const created = ctx.context.newSession
            const kind = passwordPathKinds[ctx.path ?? '']
            try {
              await clearThrottle(deps.db, [before.key])
              if (ctx.path === '/change-password' && created) {
                // Better Auth made a fresh session without the old one's confirmation; it keeps
                // it, so a password change never confirms a session by itself (AC-7).
                if (before.confirmedAt) {
                  await confirmSession(deps.db, {
                    sessionId: created.session.id,
                    at: before.confirmedAt,
                  })
                }
              }
              if (
                ctx.path === '/change-password' ||
                ctx.path === '/two-factor/disable'
              ) {
                await forgetTrustedBrowsers(deps.db, { userId: before.userId })
              }
              // A new password ends a pending email change too, so a link someone started
              // from a session that is now signed out stops working (spec 0014, AC-10).
              // It also lifts the code step's account wide lock (AC-3): the old password that
              // let someone reach the code step no longer works.
              if (ctx.path === '/change-password') {
                await cancelEmailChange(deps.db, { userId: before.userId })
                await clearThrottle(deps.db, [
                  codeKeysFor(before.userId, undefined).code,
                ])
              }
            } catch (error) {
              deps.logger.error(
                { event: 'password_path_after_failed' },
                'password_path_after_failed',
              )
              deps.reportError(error)
            }
            if (kind) {
              await record([
                {
                  userId: before.userId,
                  kind,
                  sessionId: created?.session.id,
                  ...facts,
                },
              ])
            }
            // The new session's token reaches the browser only as the httpOnly cookie.
            if (ctx.path === '/change-password') return ctx.json({ ok: true })
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin

  return betterAuth({
    appName: 'Grønt Lys',
    baseURL: deps.baseURL,
    secret: deps.secret,
    trustedOrigins: [deps.baseURL],
    database: drizzleAdapter(deps.db, {
      provider: 'pg',
      schema: {
        user,
        session,
        auth_credential: authCredential,
        verification,
        rateLimit,
        two_factor: twoFactorTable,
      },
    }),
    user: {
      additionalFields: {
        lastSchoolId: { type: 'string', required: false, input: false },
      },
    },
    account: { modelName: 'auth_credential' },
    verification: {
      storeIdentifier: {
        default: 'plain',
        overrides: {
          [resetPrefix]: {
            hash: async (identifier) => storedResetIdentifier(identifier),
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength,
      maxPasswordLength,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      // Queues the email and its delivery row through the worker (spec 0009, AC-1); the link is
      // built from the token, not Better Auth's `url`, and the payload holds only the delivery
      // id, the address, the template and the link. Runs off the response path, so a real
      // account answers as fast as an unknown email, and a failed queue reaches Sentry instead
      // of Better Auth's catch all.
      sendResetPassword: async ({ user: account, token }, request) => {
        const facts = requestFacts(request, undefined)
        later('reset_email_queue_failed', async () => {
          await queueEmail(deps.db, {
            deliveryId: randomUUID(),
            to: account.email,
            template: 'password_reset',
            fields: {
              link: `${deps.baseURL}/tilbakestill-passord?token=${encodeURIComponent(token)}`,
            },
            userId: account.id,
          })
          await record([
            { userId: account.id, kind: 'reset_requested', ...facts },
          ])
        })
      },
      // A completed reset proves the mailbox (spec 0010, AC-12), whichever reset it was, and
      // forgets every remembered browser and any pending email change (spec 0014, AC-6, AC-10).
      onPasswordReset: async ({ user: account }, request) => {
        await markEmailVerified(deps.db, account.id)
        await forgetTrustedBrowsers(deps.db, { userId: account.id })
        await cancelEmailChange(deps.db, { userId: account.id })
        await clearThrottle(deps.db, [codeKeysFor(account.id, undefined).code])
        await record([
          {
            userId: account.id,
            kind: 'reset_done',
            ...requestFacts(request, undefined),
          },
        ])
      },
    },
    session: {
      expiresIn: sessionExpiresInSeconds,
      updateAge: sessionUpdateAgeSeconds,
      cookieCache: { enabled: false },
      // The last sign in or step up (spec 0014, AC-7). A field Better Auth knows, so a session it
      // mints in place of another (the setup, a password change) copies the old value.
      additionalFields: {
        confirmedAt: { type: 'date', required: false, input: false },
      },
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60, max: 3 },
        '/reset-password': { window: 60, max: 5 },
        // On top of the plugin's own 3 per 10 seconds on every `/two-factor/*` path (spec 0014).
        '/two-factor/enable': { window: 60, max: 5 },
        '/two-factor/verify-totp': { window: 60, max: 5 },
        '/two-factor/verify-backup-code': { window: 60, max: 5 },
        '/change-password': { window: 60, max: 5 },
        // Never matches a request. Better Auth prunes `rate_limit` rows older than its longest
        // window, so this keeps our day long school invite windows (spec 0010, AC-16), hour long
        // reset windows and 15 minute sign in windows alive.
        '/__email-throttle-windows': { window: 24 * 60 * 60, max: 1 },
      },
    },
    advanced: {
      // Explicit, so the tests run the real origin and CSRF check too (Better Auth skips it when
      // NODE_ENV is test unless told otherwise).
      disableOriginCheck: false,
      ipAddress: ipOptions().advanced.ipAddress,
      useSecureCookies: deps.secureCookies,
      database: { generateId: false },
    },
    logger: {
      level: 'warn',
      // Better Auth's own messages only; its extra arguments can hold personal data.
      log: (level, message) =>
        deps.logger[level]({ source: 'better-auth' }, message),
    },
    // `sign_in` is recorded by `signInSteps`, not a `session.create` database hook, which also
    // fires for the session the plugin deletes before the code step (spec 0014, AC-13).
    hooks: { before },
    plugins: [
      twoFactor({
        issuer: 'Grønt Lys',
        twoFactorTable: 'two_factor',
        totpOptions: { digits: 6, period: 30 },
        backupCodeOptions: { amount: 10, storeBackupCodes: 'encrypted' },
        trustDeviceMaxAge: trustedBrowserDays * 24 * 60 * 60,
        twoFactorCookieMaxAge: codeStepSeconds,
        // Our own two counts replace the plugin's per account lock (AC-3, `countCode`).
        accountLockout: { enabled: false },
      }),
      // After `twoFactor()`, whose answer it reads (a test pins the order).
      signInSteps,
      // Last, so a cookie set while reading a session (the sliding refresh) reaches the browser.
      tanstackStartCookies(),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>

// The account event each password path records once it passes. Turning two factor on records
// at its first code instead (AC-1).
const passwordPathKinds: Readonly<
  Record<
    string,
    'two_factor_disabled' | 'backup_codes_generated' | 'password_changed'
  >
> = {
  '/two-factor/disable': 'two_factor_disabled',
  '/two-factor/generate-backup-codes': 'backup_codes_generated',
  '/change-password': 'password_changed',
}

function confirmedAtOf(session: object): Date | undefined {
  const value = (session as { confirmedAt?: unknown }).confirmedAt
  if (value instanceof Date) return value
  return typeof value === 'string' ? new Date(value) : undefined
}

// Compares in constant time for strings of one length, so the time taken tells nothing.
export function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function emailOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const email = (body as { email?: unknown }).email
  return typeof email === 'string' && email.trim() !== '' ? email : undefined
}

// Railway's edge sets `x-real-ip` to the address it saw; the leftmost `x-forwarded-for` entry is
// whatever the client sent (spec 0012, AC-25). An environment behind Cloudflare's proxy reads
// `cf-connecting-ip` instead (CLIENT_IP_HEADER), checked at boot with the rest of the auth env.
let ipOptionsMemo:
  | { advanced: { ipAddress: { ipAddressHeaders: string[] } } }
  | undefined

function ipOptions() {
  ipOptionsMemo ??= {
    advanced: {
      ipAddress: {
        ipAddressHeaders: [parseEnv(clientIpEnvSchema).CLIENT_IP_HEADER],
      },
    },
  }
  return ipOptionsMemo
}

// The IP and browser of a request, with Better Auth's own rule for the IP header (one value
// only, else none), so events and sessions always agree.
export function requestFacts(
  source: Request | Headers | undefined,
  options: Parameters<typeof getIP>[1] | undefined,
): RequestFacts {
  if (!source) return {}
  const headers = source instanceof Headers ? source : source.headers
  return {
    ipAddress: getIP(source, options ?? ipOptions()) ?? undefined,
    userAgent: headers.get('user-agent') ?? undefined,
  }
}
