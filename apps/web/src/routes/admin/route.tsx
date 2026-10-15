import {
  createFileRoute,
  notFound,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { accountLanding } from '#/features/account/landing'
import { amISystemAdmin } from '#/features/account/system-admin'
import { PageFrame } from '#/features/shell/page-frame'

// /admin (spec 0008, AC-2): anyone signed out or without a `system_admin` row gets the app's
// plain 404, with no redirect to /logg-inn. The pages' code is split per route, so it reaches a
// browser only once this check has passed; every server function checks again on each call.
// A system admin without two factor goes to its setup first (spec 0014, AC-4).
export const Route = createFileRoute('/admin')({
  beforeLoad: async () => {
    const admin = await amISystemAdmin({ data: {} })
    if (!admin.ok || !admin.value) throw notFound()
    const landing = await accountLanding({ data: {} })
    if (landing.ok && landing.value.kind === 'two_factor_setup') {
      throw redirect({ to: '/konto/to-trinn' })
    }
  },
  component: AdminLayout,
})

function AdminLayout() {
  return (
    <PageFrame signedIn wide>
      <Outlet />
    </PageFrame>
  )
}
