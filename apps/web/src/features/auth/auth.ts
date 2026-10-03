import {
  maxPasswordLength,
  minPasswordLength,
  sessionExpiresInSeconds,
  sessionUpdateAgeSeconds,
  type ThrottleKind,
  throttleVerdict,
  throttleWindowsMs,
} from '@gront-lys/core/auth'
import {
  type AccountEventInput,
  clearThrottle,
  countThrottle,
  type Db,
  deleteResetTokens,
  findUserIdByEmail,
  queueSendEmail,
  recordAccountEvents,
} from '@gront-lys/db'
import {
  authCredential,
  rateLimit,
  session,
  user,
  verification,
} from '@gront-lys/db/schema'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import {
  APIError,
  createAuthMiddleware,
  getIP,
  getSessionFromCtx,
  isAPIError,
} from 'better-auth/api'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { type BreachAnswer, checkBreached } from './breach'
import { type ThrottleHasher, throttleHasher } from './throttle-keys'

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
}

// The four Better Auth endpoints the app answers (AC-17); the `/api/auth/$` route 404s the rest.
export const allowedAuthPaths: readonly string[] = [
  '/sign-in/email',
  '/sign-out',
  '/request-password-reset',
  '/reset-password',
]

export type EmailThrottled = {
  readonly code: 'EMAIL_THROTTLED'
  readonly retryAfterSeconds: number
}

type RequestFacts = { ipAddress?: string; userAgent?: string }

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

  // One attempt counted on each sign in key, atomically, before the password is checked (AC-3).
  async function countSignIn(email: string, ip: string | undefined) {
    const keys = keysFor(email, ip)
    const at = now()
    const kinds: readonly ThrottleKind[] = ['email_ip', 'email']
    const counted = await Promise.all(
      kinds.map((kind) =>
        countThrottle(deps.db, {
          key: keys[kind],
          windowMs: throttleWindowsMs[kind],
          now: at,
        }),
      ),
    )
    return kinds.map((kind, i) => {
      const count = counted[i]
      if (!count) throw new Error('missing throttle count')
      return throttleVerdict(kind, count, at)
    })
  }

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
      const verdicts = await countSignIn(email, facts.ipAddress)
      const refusals = verdicts.flatMap((v) => (v.refused ? [v] : []))
      if (refusals.length === 0) return
      if (refusals.some((v) => v.first)) {
        await recordForEmail(email, {
          kind: 'sign_in_failed',
          reason: 'throttled',
          ...facts,
        })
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
      const userId = await findUserIdByEmail(deps.db, email)
      if (userId) await deleteResetTokens(deps.db, userId)
      return
    }

    if (ctx.path === '/reset-password') {
      const password = (ctx.body as { newPassword?: unknown } | undefined)
        ?.newPassword
      if (
        typeof password !== 'string' ||
        password.length < minPasswordLength ||
        password.length > maxPasswordLength
      ) {
        return
      }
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

  const after = createAuthMiddleware(async (ctx) => {
    if (ctx.path !== '/sign-in/email') return
    const email = emailOf(ctx.body)
    if (!email) return
    const facts = requestFacts(ctx.request ?? ctx.headers, ctx.context.options)
    const returned = ctx.context.returned
    if (isAPIError(returned)) {
      if (returned.statusCode === 401) {
        await recordForEmail(email, {
          kind: 'sign_in_failed',
          reason: 'wrong_password',
          ...facts,
        })
      }
      return
    }
    // Success clears both counts for the email (AC-3). The body loses the session token: it
    // reaches the browser only as the httpOnly cookie (AC-17).
    const keys = keysFor(email, facts.ipAddress)
    await clearThrottle(deps.db, [keys.email_ip, keys.email])
    return ctx.json({ ok: true })
  })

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
      },
    }),
    user: {
      additionalFields: {
        lastSchoolId: { type: 'string', required: false, input: false },
      },
    },
    account: { modelName: 'auth_credential' },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength,
      maxPasswordLength,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      // Queues the email through the worker; the link is built from the token, not Better
      // Auth's `url`, and the payload holds only the address, the template and the link.
      sendResetPassword: async ({ user: account, token }, request) => {
        await queueSendEmail(deps.db, {
          to: account.email,
          template: 'password_reset',
          link: `${deps.baseURL}/tilbakestill-passord?token=${encodeURIComponent(token)}`,
        })
        await record([
          {
            userId: account.id,
            kind: 'reset_requested',
            ...requestFacts(request, undefined),
          },
        ])
      },
      onPasswordReset: async ({ user: account }, request) => {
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
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60, max: 3 },
        // Never matches a request. Better Auth prunes `rate_limit` rows older than its longest
        // window, so this keeps our hour long reset windows (and 15 minute sign in windows) alive.
        '/__email-throttle-windows': { window: 60 * 60, max: 1 },
      },
    },
    advanced: {
      ipAddress: ipOptions.advanced.ipAddress,
      useSecureCookies: deps.secureCookies,
      database: { generateId: false },
    },
    logger: {
      level: 'warn',
      // Better Auth's own messages only; its extra arguments can hold personal data.
      log: (level, message) =>
        deps.logger[level]({ source: 'better-auth' }, message),
    },
    hooks: { before, after },
    databaseHooks: {
      session: {
        create: {
          after: async (created) => {
            await record([
              {
                userId: created.userId,
                kind: 'sign_in',
                sessionId: created.id,
                ipAddress: created.ipAddress ?? undefined,
                userAgent: created.userAgent ?? undefined,
              },
            ])
          },
        },
      },
    },
    // Last, so a cookie set while reading a session (the sliding refresh) reaches the browser.
    plugins: [tanstackStartCookies()],
  })
}

export type Auth = ReturnType<typeof createAuth>

function emailOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const email = (body as { email?: unknown }).email
  return typeof email === 'string' && email.trim() !== '' ? email : undefined
}

const ipOptions = {
  advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
}

function requestFacts(
  source: Request | Headers | undefined,
  options: Parameters<typeof getIP>[1] | undefined,
): RequestFacts {
  if (!source) return {}
  const headers = source instanceof Headers ? source : source.headers
  return {
    ipAddress: getIP(source, options ?? ipOptions) ?? undefined,
    userAgent: headers.get('user-agent') ?? undefined,
  }
}
