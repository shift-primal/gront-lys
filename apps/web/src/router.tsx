import { scrubSentry, sentryDataCollection } from '@gront-lys/config/sentry'
import * as Sentry from '@sentry/tanstackstart-react'
import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { readClientConfig } from '#/features/shell/client-config'
import { getCspNonce } from '#/features/shell/csp'
import { PageError } from '#/features/shell/page-error'
import { PagePending } from '#/features/shell/page-pending'
import { stringifySearch } from '#/features/shell/search-params'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    // Without it a failed load shows TanStack's English error box.
    defaultErrorComponent: PageError,
    // Row skeletons after 300ms, held for 300ms so they never flash (spec 0032, AC-22).
    defaultPendingComponent: PagePending,
    defaultPendingMs: 300,
    defaultPendingMinMs: 300,
    // Lists go in the URL as repeated params (spec 0018, AC-14).
    stringifySearch,
    // This request's nonce on every inline script and style tag (spec 0001).
    ssr: { nonce: getCspNonce() },
  })

  // The server renders the DSN, environment and release into the page (spec 0012, AC-9).
  const config = router.isServer ? undefined : readClientConfig(document)
  if (config?.sentryDsn) {
    Sentry.init({
      dsn: config.sentryDsn,
      environment: config.environment,
      release: config.release,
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
