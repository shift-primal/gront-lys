import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Drawer } from '@gront-lys/ui/drawer'
import { Icon } from '@gront-lys/ui/icon'
import { PanelLeft } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { Tooltip, TooltipProvider } from '@gront-lys/ui/tooltip'
import { useRouterState } from '@tanstack/react-router'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { roleLabel } from '#/features/account/labels'
import { AccountMenu } from './account-menu'
import { LogoMark } from './logo-mark'
import { navTitle } from './nav'
import { NavList } from './nav-list'
import { RouteFocus } from './route-focus'
import { useSidebarCollapsed } from './sidebar-collapse'
import { MAIN_ID, SkipLink } from './skip-link'
import { TabBar } from './tab-bar'
import { ThemeMenu } from './theme-menu'

const DESKTOP = '(min-width: 64rem)'

// The open school and the signed in member's role there (spec 0006, AC-13). The styleguide shows
// the shell with none, so its nav is empty.
export type ShellSchool = {
  readonly slug: string
  readonly displayName: string
  readonly role: MemberRole
  readonly access: 'full' | 'read_only'
  // Open inbox items, for the nav pill and the tab dot (spec 0007, AC-7).
  readonly inboxCount?: number
}

// True below AppShell, so a page that fails to load does not draw a second frame (`PageError`).
const InAppShell = createContext(false)

export function useInAppShell(): boolean {
  return useContext(InAppShell)
}

// The top bar always names the open school (scope #14): from 1024px with the role beside it, below
// that under the page title. The school switcher sits in the account menu.
//
// From 1024px a left sidebar holds the brand and the navigation, and can collapse to icons. Below it a bottom tab
// bar holds the first nav items and Meny, which opens the whole menu as a bottom sheet. The top bar is the one
// `header`; one `main`; one `nav` named Hovedmeny in view at a time (spec 0005, AC-4).
export function AppShell({
  school,
  children,
}: {
  readonly school?: ShellSchool
  readonly children: ReactNode
}) {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [collapsed, toggleCollapsed] = useSidebarCollapsed()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const focusMainOnClose = useRef(false)

  // Growing past the breakpoint with the sheet open would leave a sheet over a sidebar.
  useEffect(() => {
    const query = window.matchMedia(DESKTOP)
    const onChange = () => query.matches && setSheetOpen(false)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  function handleNavigate(to: string) {
    // A link to another page closes the sheet and focus goes to main, not back to the Meny tab.
    focusMainOnClose.current = to !== pathname
    setSheetOpen(false)
  }

  const collapseLabel = collapsed ? m.nav_expand() : m.nav_collapse()
  const collapseButton = (
    <Button
      variant="nav"
      iconOnly={collapsed}
      aria-label={collapseLabel}
      onClick={toggleCollapsed}
    >
      <Icon icon={PanelLeft} />
      {collapsed ? null : collapseLabel}
    </Button>
  )

  return (
    <TooltipProvider>
      <div className="min-h-dvh lg:flex">
        <SkipLink />
        <RouteFocus />
        <div
          className={cn(
            'hidden border-r border-border bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:shrink-0 lg:flex-col',
            collapsed ? 'lg:w-sidebar-collapsed' : 'lg:w-sidebar',
          )}
        >
          <div
            className={cn(
              'flex min-h-topbar items-center gap-3 px-4',
              collapsed && 'justify-center px-0',
            )}
          >
            <LogoMark />
            {collapsed ? null : (
              <span className="font-bold">{m.app_name()}</span>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <NavList school={school} collapsed={collapsed} />
          </div>
          <div className="border-t border-border p-3">
            {collapsed ? (
              <Tooltip label={collapseLabel}>{collapseButton}</Tooltip>
            ) : (
              collapseButton
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col pb-tabbar">
          <header className="sticky top-0 z-20 flex min-h-topbar items-center gap-3 border-b border-border bg-surface px-gutter">
            <span className="flex min-w-0 items-center gap-2 lg:hidden">
              <LogoMark />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-topbar font-bold">
                  {navTitle(pathname, school?.slug)}
                </span>
                {school ? (
                  <span className="truncate text-sm text-text-muted">
                    {school.displayName}
                  </span>
                ) : null}
              </span>
            </span>
            {school ? (
              <span className="hidden min-w-0 items-baseline gap-2 lg:flex">
                <span className="truncate font-semibold">
                  {school.displayName}
                </span>
                <span className="shrink-0 text-sm text-text-muted">
                  {roleLabel(school.role)}
                </span>
              </span>
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              <ThemeMenu />
              {school ? <AccountMenu schoolSlug={school.slug} /> : null}
            </div>
          </header>
          <main
            id={MAIN_ID}
            tabIndex={-1}
            aria-labelledby={PAGE_TITLE_ID}
            className="min-w-0 flex-1 px-gutter py-8"
          >
            <div className="mx-auto flex w-full max-w-page flex-col gap-6">
              {school?.access === 'read_only' ? (
                <InlineStatus tone="warning">
                  {m.school_read_only()}
                </InlineStatus>
              ) : null}
              <div>
                <InAppShell value>{children}</InAppShell>
              </div>
            </div>
          </main>
        </div>

        <TabBar
          school={school}
          menuOpen={sheetOpen}
          onOpenMenu={() => {
            focusMainOnClose.current = false
            setSheetOpen(true)
          }}
        />
        <Drawer
          side="bottom"
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={m.nav_drawer_title()}
          finalFocus={() =>
            focusMainOnClose.current
              ? (document.getElementById(MAIN_ID) ?? true)
              : true
          }
        >
          <NavList
            school={school}
            variant="sheet"
            onNavigate={handleNavigate}
          />
          <p className="text-sm text-text-muted">{m.privacy_note()}</p>
        </Drawer>
      </div>
    </TooltipProvider>
  )
}
