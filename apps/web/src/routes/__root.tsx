import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { ToastRegion } from '@gront-lys/ui/toast'
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router'
import { AppShell } from '#/features/shell/app-shell'
import { getTheme } from '#/features/shell/theme'
import { UiStringsFromMessages } from '#/features/shell/ui-strings'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  beforeLoad: () => ({ theme: getTheme() }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: m.app_name() },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: NotFound,
})

// The theme is read in beforeLoad, so the server's first paint already has it (no flash).
function RootDocument({ children }: { children: React.ReactNode }) {
  const { theme } = Route.useRouteContext()
  return (
    <html lang="nb" data-theme={theme}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootLayout() {
  return (
    <UiStringsFromMessages>
      <ToastRegion>
        <AppShell>
          <Outlet />
        </AppShell>
      </ToastRegion>
    </UiStringsFromMessages>
  )
}

function NotFound() {
  return <PageHeader title={m.not_found_title()} lead={m.not_found_lead()} />
}
