import {
  type AuthEnv,
  authEnvSchema,
  parseEnv,
  type ServerEnv,
  serverEnvSchema,
} from '@gront-lys/config/env'
import { createLogger, type Logger } from '@gront-lys/config/logger'
import { createPooledDb, type Db } from '@gront-lys/db'
import * as Sentry from '@sentry/tanstackstart-react'
import { getRequest } from '@tanstack/react-start/server'
import type { AccountDeps, SignedIn } from '#/features/access/account-fn'
import type { SchoolDeps } from '#/features/access/school-fn'
import { type Auth, createAuth } from './auth'

// Server only: the web process's env, logger, pooled database and Better Auth, built once on
// first use. Every server function and the `/api/auth/$` route reach them through here.
export type ServerContext = {
  readonly env: ServerEnv & AuthEnv
  readonly logger: Logger
  readonly db: Db
  readonly auth: Auth
  // The session behind the current request; an expired or ended one counts as none (AC-4).
  readonly resolveSession: () => Promise<SignedIn | undefined>
  readonly school: SchoolDeps
  readonly account: AccountDeps
}

let built: ServerContext | undefined

export function serverContext(): ServerContext {
  if (built) return built
  const env = { ...parseEnv(serverEnvSchema), ...parseEnv(authEnvSchema) }
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL })
  const { db } = createPooledDb(env.DATABASE_URL)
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

  built = {
    env,
    logger,
    db,
    auth,
    resolveSession,
    school: {
      db,
      logger,
      resolveUserId: async () => (await resolveSession())?.userId,
    },
    account: { db, resolveSession },
  }
  return built
}
