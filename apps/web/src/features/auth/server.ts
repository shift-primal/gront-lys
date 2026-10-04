import {
  type AuthEnv,
  authEnvSchema,
  parseEnv,
  type ServerEnv,
  serverEnvSchema,
} from '@gront-lys/config/env'
import { createLogger, type Logger } from '@gront-lys/config/logger'
import { createPlatformDb, createPooledDb, type Db } from '@gront-lys/db'
import * as Sentry from '@sentry/tanstackstart-react'
import { getRequest } from '@tanstack/react-start/server'
import type { AccountDeps, SignedIn } from '#/features/access/account-fn'
import type { InviteDeps } from '#/features/access/invite-fn'
import type { PlatformDeps } from '#/features/access/platform-fn'
import type { SchoolDeps } from '#/features/access/school-fn'
import { type Auth, createAuth, requestFacts } from './auth'
import { inviteThrottleKey } from './throttle-keys'

// Server only: the web process's env, logger, pooled database and Better Auth, built once on
// first use. Every server function and the `/api/auth/$` route reach them through here.
export type ServerContext = {
  readonly env: ServerEnv & AuthEnv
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
}

let built: ServerContext | undefined

export function serverContext(): ServerContext {
  if (built) return built
  const env = { ...parseEnv(serverEnvSchema), ...parseEnv(authEnvSchema) }
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL })
  const { db } = createPooledDb(env.DATABASE_URL)
  const { db: platformDb } = createPlatformDb(env.DATABASE_URL_PLATFORM)
  const auth = createAuth({
    db,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    secureCookies: env.APP_ENV !== 'local',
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

  const resolveUserId = async () => (await resolveSession())?.userId

  built = {
    env,
    logger,
    db,
    platformDb,
    auth,
    resolveSession,
    school: { db, logger, resolveUserId },
    account: { db, resolveSession },
    platform: { db: platformDb, logger, resolveUserId },
    invite: {
      db,
      resolveSession,
      requestFacts: () => requestFacts(getRequest(), undefined),
      throttleKey: inviteThrottleKey(env.BETTER_AUTH_SECRET),
    },
  }
  return built
}
