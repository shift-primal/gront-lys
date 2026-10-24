import * as Sentry from '@sentry/tanstackstart-react'
import { serverContext } from '#/features/auth/server'
import { renderQueue } from './render-queue'
import type { PrintDeps } from './route'

// One queue per web process (spec 0036, AC-4): wait at most 10 seconds for a turn, 20 to render.
const queue = renderQueue({ waitMs: 10_000, budgetMs: 20_000 })

export function printDeps(): PrintDeps {
  const context = serverContext()
  return {
    ...context.school,
    logger: context.logger,
    origin: new URL(context.env.BETTER_AUTH_URL).origin,
    queue,
    reportError: (error) => Sentry.captureException(error),
  }
}
