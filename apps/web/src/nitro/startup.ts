import {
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

async function checkDatabaseRoles(env: ServerEnv) {
  const pools = [
    ['app', createPooledDb(env.DATABASE_URL).pool],
    ['platform', createPlatformDb(env.DATABASE_URL_PLATFORM).pool],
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

  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.APP_ENV,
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
})
