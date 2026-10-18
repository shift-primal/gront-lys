import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { AppShell, type ShellSchool } from '#/features/shell/app-shell'
import { pageHead } from '#/features/shell/page-head'

// Development only (spec 0005, AC-13): the page is imported behind the same flag as the check,
// so Vite drops it from a production build.
const Styleguide = import.meta.env.DEV
  ? lazy(() =>
      import('#/features/styleguide/styleguide').then((mod) => ({
        default: mod.Styleguide,
      })),
    )
  : undefined

// The shell as a faglig leder sees it, around a school that does not exist, so its nav links
// lead to the not found page.
const demoSchool: ShellSchool = {
  slug: 'stilguide',
  displayName: 'Stilguide',
  role: 'faglig_leder',
  access: 'full',
  inboxCount: 3,
}

export const Route = createFileRoute('/styleguide')({
  head: () => pageHead(m.styleguide_title()),
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  component: () =>
    Styleguide ? (
      <AppShell school={demoSchool}>
        <Suspense>
          <Styleguide />
        </Suspense>
      </AppShell>
    ) : null,
})
