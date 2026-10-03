import { isValidSlug } from '@gront-lys/core/tenancy'
import { createFileRoute, notFound, Outlet } from '@tanstack/react-router'
import { requireAccount } from '#/features/auth/guard'
import { openSchool } from '#/features/school/open-school'
import { SchoolPaused } from '#/features/school/school-paused'
import { AppShell } from '#/features/shell/app-shell'

// Every school page sits under /s/<slug>/ and opens the school through `withSchool` first
// (spec 0006, AC-13): not_found shows the not found page, paused the paused notice, and a
// closed school the read only banner. Signed out goes to /logg-inn with `til` (AC-5).
export const Route = createFileRoute('/s/$schoolSlug')({
  beforeLoad: async ({ params, location }) => {
    // A slug that cannot exist is not found, never a failed validation.
    if (!isValidSlug(params.schoolSlug)) {
      await requireAccount(location)
      throw notFound()
    }
    const opened = await openSchool({ data: { slug: params.schoolSlug } })
    if (opened.ok) {
      return { school: { slug: params.schoolSlug, ...opened.value } }
    }
    if (opened.error === 'paused') return { school: undefined }
    await requireAccount(location)
    throw notFound()
  },
  component: SchoolLayout,
})

function SchoolLayout() {
  const { school } = Route.useRouteContext()
  if (!school) return <SchoolPaused />
  return (
    <AppShell school={school}>
      <Outlet />
    </AppShell>
  )
}
