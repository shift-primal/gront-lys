import { scrubSentry, sentryDataCollection } from '@gront-lys/config/sentry'
import * as Sentry from '@sentry/tanstackstart-react'
import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { PageError } from '#/features/shell/page-error'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    // Without it a failed load shows TanStack's English error box.
    defaultErrorComponent: PageError,
  })

  if (!router.isServer && import.meta.env.VITE_SENTRY_DSN) {
    Sentry.init({
      dsn: import.meta.env.VITE_SENTRY_DSN,
      environment: import.meta.env.MODE,
      release: import.meta.env.VITE_SENTRY_RELEASE,
      dataCollection: sentryDataCollection,
      tracesSampleRate: 0,
      beforeSend: scrubSentry,
      beforeBreadcrumb: scrubSentry,
    })
  }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
  // In memory history only, never in a URL: the invite page fills in the sign in email when
  // its own sign in failed (spec 0008, AC-11).
  interface HistoryState {
    inviteEmail?: string
  }
}
