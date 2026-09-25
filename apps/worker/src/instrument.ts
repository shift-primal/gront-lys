// Must be the first import in index.ts so startup errors reach Sentry too.
import * as Sentry from '@sentry/node'
import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { sentryDataCollection } from '@gront-lys/config/sentry'

export const env = parseEnv(serverEnvSchema)

if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.APP_ENV,
    dataCollection: sentryDataCollection,
    tracesSampleRate: 0,
  })
}
