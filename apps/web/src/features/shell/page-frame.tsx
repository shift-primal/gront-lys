import { m } from '@gront-lys/i18n/messages'
import { BrandMark } from '@gront-lys/ui/brand-mark'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { SiteFooter } from '#/features/public/site-footer'
import { AccountMenu } from './account-menu'
import { InvalidFocus } from './invalid-focus'
import { ReportProblemProvider } from './report-problem'
import { RouteFocus } from './route-focus'
import { MAIN_ID, SkipLink } from './skip-link'
import { ThemeMenu } from './theme-menu'

// The frame for pages outside a school: sign in, password reset, the school picker and Konto.
// One header band with the brand and the theme menu (the account menu, which holds Tema, when
// signed in; spec 0032, AC-24), one
// `main` that names itself after the page's h1, text width content (spec 0005 shell rules).
// `wide` gives a page with a table (the admin area) the full page width instead, and `bare` hands
// `main` to the landing page, which lays out its own bands. The brand links home and the footer
// links privacy, terms and the agreement (spec 0027, AC-10).
export function PageFrame({
  signedIn = false,
  wide = false,
  bare = false,
  children,
}: {
  readonly signedIn?: boolean
  readonly wide?: boolean
  readonly bare?: boolean
  readonly children: ReactNode
}) {
  return (
    <ReportProblemProvider>
      <div className="flex min-h-dvh flex-col">
        <SkipLink />
        <RouteFocus />
        <InvalidFocus />
        <header className="flex min-h-topbar items-center gap-3 border-b border-head-border bg-head px-gutter py-2.5 text-head-text">
          <Link
            to="/"
            className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-control text-head-text no-underline visited:text-head-text"
          >
            <BrandMark />
            {/* `pe-0.5` keeps the last letter's ink, which the tight tracking pushes past the box. */}
            <span className="truncate pe-0.5 text-lg font-bold tracking-heading">
              {m.app_name()}
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            {signedIn ? <AccountMenu /> : <ThemeMenu />}
          </div>
        </header>
        <main
          id={MAIN_ID}
          tabIndex={-1}
          aria-labelledby={PAGE_TITLE_ID}
          className={bare ? 'min-w-0 flex-1' : 'min-w-0 flex-1 px-gutter py-8'}
        >
          {bare ? (
            children
          ) : (
            // `data-framed`: the text column is narrower than the page, so its panels and rows
            // close their sides (spec 0032).
            <div
              data-framed={wide ? undefined : true}
              className={`flex w-full flex-col gap-6 ${wide ? '' : 'mx-auto max-w-text'}`}
            >
              {children}
            </div>
          )}
        </main>
        <SiteFooter />
      </div>
    </ReportProblemProvider>
  )
}
