import * as Sentry from '@sentry/tanstackstart-react'
import { definePlugin } from 'nitro'
import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { sentryDataCollection } from '@gront-lys/config/sentry'

// Nitro loads the app lazily; this plugin runs at boot, so bad env stops the process before the first request.
export default definePlugin(() => {
  const env = parseEnv(serverEnvSchema)

  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.APP_ENV,
      dataCollection: sentryDataCollection,
      tracesSampleRate: 0,
    })
  }

  createLogger({ service: 'web', level: env.LOG_LEVEL }).info(
    { env: env.APP_ENV },
    'web ready',
  )
})
