import { isValidSlug } from '@gront-lys/core/tenancy'
import {
  createFileRoute,
  notFound,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { requireAccount } from '#/features/auth/guard'
import { DraftMember } from '#/features/drafts/draft-scope'
import { myInboxCount } from '#/features/inbox/server'
import { openSchool } from '#/features/school/open-school'
import { SchoolPaused } from '#/features/school/school-paused'
import { AppShell } from '#/features/shell/app-shell'
import { NotFound, SchoolNotFound } from '#/features/shell/not-found'
import { NoPending } from '#/features/shell/page-pending'

// Every school page sits under /s/<slug>/ and opens the school through `withSchool` first
// (spec 0006, AC-13): not_found shows the not found page, paused the paused notice, and a
// closed school the read only banner. Signed out goes to /logg-inn with `til` (AC-5). An account
// that must use two factor and has not set it up goes to its setup (spec 0014, AC-4).
export const Route = createFileRoute('/s/$schoolSlug')({
  beforeLoad: async ({ params, location, preload }) => {
    // A slug that cannot exist is not found, never a failed validation.
    if (!isValidSlug(params.schoolSlug)) {
      await requireAccount(location)
      throw notFound()
    }
    const data = { slug: params.schoolSlug }
    // The inbox count rides along on every navigation inside the school (spec 0007, AC-7). It is
    // only a pill, so a failed count shows none instead of failing every school page.
    const [opened, count] = await Promise.all([
      openSchool({ data: { ...data, preload } }),
      myInboxCount({ data }).catch(() => undefined),
    ])
    if (opened.ok) {
      return {
        school: {
          slug: params.schoolSlug,
          ...opened.value,
          inboxCount: count?.ok ? count.value.count : 0,
        },
      }
    }
    if (opened.error === 'paused') return { school: undefined }
    if (opened.error === 'two_factor_setup_required') {
      throw redirect({ to: '/konto/to-trinn' })
    }
    await requireAccount(location)
    throw notFound()
  },
  pendingComponent: NoPending,
  component: SchoolLayout,
  notFoundComponent: SchoolLayoutNotFound,
})

function SchoolLayout() {
  const { school } = Route.useRouteContext()
  if (!school) return <SchoolPaused />
  return (
    <DraftMember memberId={school.memberId}>
      <AppShell school={school}>
        <Outlet />
      </AppShell>
    </DraftMember>
  )
}

// A page under an open school that is missing or not for this role keeps the school's shell; a
// school that did not open (unknown, not a member, paused) has no shell to keep.
function SchoolLayoutNotFound() {
  const { school } = Route.useRouteContext()
  if (!school) return <NotFound />
  return (
    <AppShell school={school}>
      <SchoolNotFound schoolSlug={school.slug} />
    </AppShell>
  )
}
