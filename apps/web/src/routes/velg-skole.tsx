import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { mySchools } from '#/features/account/landing'
import { SchoolPicker } from '#/features/account/school-picker'
import {
  landingHref,
  refusedRedirect,
  requireAccount,
} from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/velg-skole')({
  head: () => pageHead(m.landing_picker_title()),
  beforeLoad: async ({ location }) => ({
    landing: await requireAccount(location),
  }),
  loader: async ({ location, context }) => {
    const schools = await mySchools({ data: {} })
    if (!schools.ok) refusedRedirect(schools.error, location)
    // No school to pick (a system admin, or a typed address): where sign in would land instead.
    if (schools.value.length === 0) {
      throw redirect({ href: landingHref(context.landing) })
    }
    return schools.value
  },
  component: SchoolPickerPage,
})

function SchoolPickerPage() {
  return (
    <PageFrame signedIn>
      <SchoolPicker schools={Route.useLoaderData()} />
    </PageFrame>
  )
}
