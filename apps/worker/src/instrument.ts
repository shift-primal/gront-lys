// Must be the first import in index.ts so startup errors reach Sentry too.

import {
  emailEnvSchema,
  parseEnv,
  retentionEnvSchema,
  serverEnvSchema,
} from '@gront-lys/config/env'
import { scrubSentry, sentryDataCollection } from '@gront-lys/config/sentry'
import * as Sentry from '@sentry/node'

export const env = parseEnv(serverEnvSchema)
export const emailEnv = parseEnv(emailEnvSchema)
export const retentionEnv = parseEnv(retentionEnvSchema)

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
