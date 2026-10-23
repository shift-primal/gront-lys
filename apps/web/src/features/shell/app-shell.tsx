import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { BrandMark } from '@gront-lys/ui/brand-mark'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { TooltipProvider } from '@gront-lys/ui/tooltip'
import { Link } from '@tanstack/react-router'
import { createContext, type ReactNode, useContext } from 'react'
import { roleLabel } from '#/features/account/labels'
import { AccountMenu } from './account-menu'
import { InvalidFocus } from './invalid-focus'
import { ReportProblemProvider } from './report-problem'
import { RouteFocus } from './route-focus'
import { Sidebar } from './sidebar'
import { MAIN_ID, SkipLink } from './skip-link'
import { TabBar } from './tab-bar'

// The open school and the signed in member's role there (spec 0006, AC-13). The styleguide shows
// the shell with a made up school.
export type ShellSchool = {
  readonly slug: string
  readonly displayName: string
  readonly role: MemberRole
  readonly access: 'full' | 'read_only'
  // The member's own name, for the account button (spec 0032, AC-5); none when anonymised.
  readonly memberName?: string
  // The cases in I dag's Neste, for the count beside I dag (spec 0032, AC-10).
  readonly inboxCount?: number
}

// True below AppShell, so a page that fails to load does not draw a second frame (`PageError`).
const InAppShell = createContext(false)

export function useInAppShell(): boolean {
  return useContext(InAppShell)
}

// The header band every signed in page carries (spec 0032, AC-5): the brand mark, the wordmark
// and "<school> · <role>", and the account button on the right. The brand leads to I dag. From
// 1024px it stays in view, with the sidebar under it; on a phone it scrolls away.
export function ShellHeader({ school }: { readonly school: ShellSchool }) {
  return (
    <header className="flex min-h-topbar items-center justify-between gap-3 border-b border-head-border bg-head px-gutter py-2.5 text-head-text lg:sticky lg:top-0 lg:z-30">
      <Link
        to="/s/$schoolSlug/i-dag"
        params={{ schoolSlug: school.slug }}
        className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-control text-head-text no-underline visited:text-head-text"
      >
        <BrandMark />
        <span className="flex min-w-0 flex-col">
          <span className="text-lg font-bold leading-tight tracking-heading">
            {m.app_name()}
          </span>
          <span className="truncate text-sm text-head-text-muted">
            {m.shell_school_role({
              school: school.displayName,
              role: roleLabel(school.role),
            })}
          </span>
        </span>
      </Link>
      <AccountMenu
        schoolSlug={school.slug}
        person={{ name: school.memberName, role: school.role }}
      />
    </header>
  )
}

// One `header`, one `main`, one `nav` named Hovedmeny in view at a time (spec 0005, AC-4). The
// content runs the full width of its column, so rows and bands meet the sidebar and the window's
// edge instead of stopping in mid air; a page that needs a narrower measure sets its own. From
// 1024px the grouped sidebar sits left of the content; below it the tab bar holds five tabs by
// role, and Meny is its own page (spec 0032, AC-6 to AC-8). The header runs across the top.
export function AppShell({
  school,
  children,
}: {
  readonly school: ShellSchool
  readonly children: ReactNode
}) {
  return (
    <ReportProblemProvider schoolSlug={school.slug}>
      <TooltipProvider>
        <div className="flex min-h-dvh flex-col">
          <SkipLink />
          <RouteFocus />
          <InvalidFocus />
          <ShellHeader school={school} />
          <div className="flex min-w-0 flex-1 pb-tabbar">
            <Sidebar school={school} />
            <main
              id={MAIN_ID}
              tabIndex={-1}
              aria-labelledby={PAGE_TITLE_ID}
              className="min-w-0 flex-1 px-gutter pt-5"
            >
              <div className="flex w-full flex-col gap-6 pb-10">
                {school.access === 'read_only' ? (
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
          <TabBar school={school} />
        </div>
      </TooltipProvider>
    </ReportProblemProvider>
  )
}
