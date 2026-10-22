import { CSPProvider } from '@base-ui/react/csp-provider'
import { m } from '@gront-lys/i18n/messages'
import { ToastRegion } from '@gront-lys/ui/toast'
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
} from '@tanstack/react-router'
import {
  CLIENT_CONFIG_ID,
  getClientConfig,
  serializeClientConfig,
} from '#/features/shell/client-config'
import { NotFound } from '#/features/shell/not-found'
import { NoPending } from '#/features/shell/page-pending'
import { getTheme } from '#/features/shell/theme'
import { UiStringsFromMessages } from '#/features/shell/ui-strings'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  beforeLoad: () => ({ theme: getTheme(), clientConfig: getClientConfig() }),
  pendingComponent: NoPending,
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: m.app_name() },
      // Only the public pages override this, and only in production (spec 0027, AC-8).
      { name: 'robots', content: 'noindex, nofollow' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: NotFound,
})

// The theme is read in beforeLoad, so the server's first paint already has it (no flash).
function RootDocument({ children }: { children: React.ReactNode }) {
  const { theme, clientConfig } = Route.useRouteContext()
  return (
    <html lang="nb" data-theme={theme}>
      <head>
        <HeadContent />
        <script
          id={CLIENT_CONFIG_ID}
          type="application/json"
          // Escaped JSON, never run (spec 0012, AC-9).
          // biome-ignore lint/security/noDangerouslySetInnerHtml: serializeClientConfig escapes it
          dangerouslySetInnerHTML={{
            __html: serializeClientConfig(clientConfig),
          }}
        />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

// Each page picks its own frame: AppShell inside a school, PageFrame outside one (spec 0006).
// Base UI parts that write their own style or script tag take this page's nonce (spec 0001).
function RootLayout() {
  const nonce = useRouter().options.ssr?.nonce
  return (
    <CSPProvider nonce={nonce}>
      <UiStringsFromMessages>
        <ToastRegion>
          <Outlet />
        </ToastRegion>
      </UiStringsFromMessages>
    </CSPProvider>
  )
}
