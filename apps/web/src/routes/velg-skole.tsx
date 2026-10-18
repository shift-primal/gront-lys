import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { mySchools } from '#/features/account/landing'
import { SchoolPicker } from '#/features/account/school-picker'
import { refusedRedirect, requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/velg-skole')({
  head: () => pageHead(m.landing_picker_title()),
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const schools = await mySchools({ data: {} })
    if (!schools.ok) refusedRedirect(schools.error, location)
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
