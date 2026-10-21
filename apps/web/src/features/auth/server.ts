import {
  type AuthEnv,
  authEnvSchema,
  type EmailEventsEnv,
  type EmailOnEnv,
  emailEventsEnvSchema,
  emailOnEnvSchema,
  parseEnv,
  type ServerEnv,
  serverEnvSchema,
} from '@gront-lys/config/env'
import { createLogger, type Logger } from '@gront-lys/config/logger'
import {
  applyEvent,
  createPlatformDb,
  createPooledDb,
  type Db,
} from '@gront-lys/db'
import * as Sentry from '@sentry/tanstackstart-react'
import { getRequest } from '@tanstack/react-start/server'
import type { AccountDeps, SignedIn } from '#/features/access/account-fn'
import type { EmailLinkDeps } from '#/features/access/email-link-fn'
import type { InviteDeps } from '#/features/access/invite-fn'
import type { PlatformDeps } from '#/features/access/platform-fn'
import type { SchoolDeps } from '#/features/access/school-fn'
import type { EmailEventsDeps } from '#/features/email/events'
import { type Auth, createAuth, requestFacts } from './auth'
import { inviteThrottleKey } from './throttle-keys'

// Server only: the web process's env, logger, pooled database and Better Auth, built once on
// first use. Every server function and the `/api/auth/$` route reach them through here.
export type ServerContext = {
  readonly env: ServerEnv & AuthEnv & EmailEventsEnv & EmailOnEnv
  readonly logger: Logger
  readonly db: Db
  // The platform role (DATABASE_URL_PLATFORM): the admin area only (spec 0008).
  readonly platformDb: Db
  readonly auth: Auth
  // The session behind the current request; an expired or ended one counts as none (AC-4).
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly school: SchoolDeps
  readonly account: AccountDeps
  readonly platform: PlatformDeps
  readonly invite: InviteDeps
  // The email change links (spec 0014, AC-10): no session needed, the invite page's IP limit.
  readonly emailLink: EmailLinkDeps
  // Mailjet's events, written on the platform role (spec 0009, AC-6).
  readonly emailEvents: EmailEventsDeps
}

let built: ServerContext | undefined
let pools: readonly { end: () => Promise<void> }[] = []

export function serverContext(): ServerContext {
  if (built) return built
  const env = {
    ...parseEnv(serverEnvSchema),
    ...parseEnv(authEnvSchema),
    ...parseEnv(emailEventsEnvSchema),
    ...parseEnv(emailOnEnvSchema),
  }
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL })
  const app = createPooledDb(env.DATABASE_URL, { max: 5 })
  const platform = createPlatformDb(env.DATABASE_URL_PLATFORM, { max: 2 })
  const { db } = app
  const platformDb = platform.db
  pools = [app.pool, platform.pool]
  const auth = createAuth({
    db,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    secureCookies: env.APP_ENV !== 'development',
    logger,
    reportError: (error) => Sentry.captureException(error),
    reportWarning: (message) => Sentry.captureMessage(message, 'warning'),
  })

  async function resolveSession(): Promise<SignedIn | undefined> {
    const found = await auth.api.getSession({ headers: getRequest().headers })
    return found
      ? { userId: found.user.id, sessionId: found.session.id }
      : undefined
  }

  const invite: InviteDeps = {
    db,
    resolveSession,
    requestFacts: () => requestFacts(getRequest(), undefined),
    throttleKey: inviteThrottleKey(env.BETTER_AUTH_SECRET),
  }

  built = {
    env,
    logger,
    db,
    platformDb,
    auth,
    resolveSession,
    school: { db, logger, resolveSession },
    account: { db, resolveSession },
    platform: { db: platformDb, logger, resolveSession },
    invite,
    emailLink: invite,
    emailEvents: {
      secret: env.MAILJET_WEBHOOK_SECRET,
      apply: (input) => applyEvent(platformDb, input),
      log: logger,
      report: ({ level, message, tags }) => {
        Sentry.captureMessage(message, { level, tags })
      },
      reportError: (error) => Sentry.captureException(error),
    },
  }
  return built
}

// Ends both pools once the server stopped taking requests (Nitro's `close` hook on SIGTERM), so
// the process exits instead of waiting on idle connections (issue 164).
export async function closeServerContext(): Promise<void> {
  const ending = pools
  pools = []
  built = undefined
  await Promise.all(ending.map((pool) => pool.end()))
}
