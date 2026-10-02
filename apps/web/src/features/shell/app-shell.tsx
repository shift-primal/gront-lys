import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Drawer } from '@gront-lys/ui/drawer'
import { Icon } from '@gront-lys/ui/icon'
import { Menu } from '@gront-lys/ui/icons'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { useRouterState } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { NavList } from './nav-list'
import { RouteFocus } from './route-focus'
import { MAIN_ID, SkipLink } from './skip-link'
import { ThemeMenu } from './theme-menu'

const DESKTOP = '(min-width: 64rem)'

// From 1024px a left sidebar holds the navigation; below it a top bar holds the name, the theme menu and a menu button
// that opens the navigation in a drawer (spec 0005, AC-4). One `header`, one `nav` in view at a time, one `main`.
export function AppShell({ children }: { readonly children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const focusMainOnClose = useRef(false)

  // Growing past the breakpoint with the drawer open would leave a drawer over a sidebar.
  useEffect(() => {
    const query = window.matchMedia(DESKTOP)
    const onChange = () => query.matches && setDrawerOpen(false)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  function handleNavigate(to: string) {
    // A link to another page closes the drawer and focus goes to main, not back to the menu button.
    focusMainOnClose.current = to !== pathname
    setDrawerOpen(false)
  }

  return (
    <div className="min-h-dvh lg:flex">
      <SkipLink />
      <RouteFocus />
      <div className="sticky top-0 z-30 border-b border-border bg-surface lg:flex lg:h-dvh lg:w-sidebar lg:shrink-0 lg:flex-col lg:gap-6 lg:border-r lg:border-b-0 lg:p-4">
        <header className="flex min-h-topbar items-center justify-between gap-2 px-gutter lg:min-h-0 lg:px-3">
          <span className="text-lg font-semibold">{m.app_name()}</span>
          <div className="flex items-center gap-1 lg:hidden">
            <ThemeMenu />
            <Button
              variant="ghost"
              iconOnly
              aria-label={m.nav_menu_button()}
              onClick={() => {
                focusMainOnClose.current = false
                setDrawerOpen(true)
              }}
            >
              <Icon icon={Menu} />
            </Button>
          </div>
        </header>
        <div className="hidden lg:block lg:flex-1">
          <NavList />
        </div>
        <div className="hidden lg:block">
          <ThemeMenu side="top" align="start" />
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={m.nav_drawer_title()}
        finalFocus={() =>
          focusMainOnClose.current
            ? (document.getElementById(MAIN_ID) ?? true)
            : true
        }
      >
        <NavList onNavigate={handleNavigate} />
      </Drawer>

      <main
        id={MAIN_ID}
        tabIndex={-1}
        aria-labelledby={PAGE_TITLE_ID}
        className="min-w-0 flex-1 px-gutter py-8"
      >
        <div className="mx-auto w-full max-w-page">{children}</div>
      </main>
    </div>
  )
}
