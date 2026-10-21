import {
  authEnvSchema,
  emailEventsEnvSchema,
  parseEnv,
  type ServerEnv,
  serverEnvSchema,
} from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { scrubSentry, sentryDataCollection } from '@gront-lys/config/sentry'
import {
  assertRlsBound,
  createPlatformDb,
  createPooledDb,
  verifyConnection,
} from '@gront-lys/db'
import * as Sentry from '@sentry/tanstackstart-react'
import { definePlugin } from 'nitro'
import { applySecurityHeaders, securityHeaders } from './security-headers'

async function checkDatabaseRoles(env: ServerEnv) {
  const pools = [
    ['app', createPooledDb(env.DATABASE_URL, { max: 1 }).pool],
    ['platform', createPlatformDb(env.DATABASE_URL_PLATFORM, { max: 1 }).pool],
  ] as const
  try {
    for (const [label, pool] of pools) {
      await verifyConnection(pool)
      await assertRlsBound(pool, label)
    }
  } finally {
    await Promise.all(pools.map(([, pool]) => pool.end()))
  }
}

// Nitro loads the app lazily; this plugin runs at boot, so bad env stops the process before the first request.
// Plugins run synchronously, so the role check runs in the background while every request waits for it.
export default definePlugin((nitroApp) => {
  const env = parseEnv(serverEnvSchema)
  // Sign in reads these on first use; checking them here stops a bad deploy at boot (spec 0006).
  parseEnv(authEnvSchema)
  // A webhook secret that is set but too short stops the deploy too (spec 0009, AC-7).
  parseEnv(emailEventsEnvSchema)

  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.APP_ENV,
      release: env.RAILWAY_GIT_COMMIT_SHA,
      dataCollection: sentryDataCollection,
      tracesSampleRate: 0,
      beforeSend: scrubSentry,
      beforeBreadcrumb: scrubSentry,
    })
  }

  const log = createLogger({ service: 'web', level: env.LOG_LEVEL })
  const ready = checkDatabaseRoles(env).then(
    () => log.info({ env: env.APP_ENV }, 'web ready'),
    async (err: unknown) => {
      log.fatal({ err }, 'database roles check failed, refusing to boot')
      Sentry.captureException(err)
      await Sentry.flush(2_000)
      process.exit(1)
    },
  )
  nitroApp.hooks?.hook('request', () => ready)
  // SIGTERM (a Railway deploy or restart): once the last request is done, close the pools and
  // send what Sentry still holds (issue 164).
  nitroApp.hooks?.hook('close', async () => {
    const { closeServerContext } = await import('#/features/auth/server')
    await closeServerContext()
    await Sentry.flush(2_000)
    log.info('web stopped')
  })

  const headers = securityHeaders(env.APP_URL, env.SENTRY_DSN)
  nitroApp.hooks?.hook('response', (response) => {
    try {
      applySecurityHeaders(response.headers, headers)
    } catch {
      // A response with frozen headers (a proxied one) keeps its own.
    }
  })
})
