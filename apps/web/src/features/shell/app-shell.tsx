import { m } from '@gront-lys/i18n/messages'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import type { ReactNode } from 'react'
import { MAIN_ID, SkipLink } from './skip-link'

export function AppShell({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-14 w-full max-w-page items-center px-gutter">
          <span className="text-lg font-semibold">{m.app_name()}</span>
        </div>
      </header>
      <main
        id={MAIN_ID}
        tabIndex={-1}
        aria-labelledby={PAGE_TITLE_ID}
        className="mx-auto w-full max-w-page flex-1 px-gutter py-8"
      >
        {children}
      </main>
    </div>
  )
}
