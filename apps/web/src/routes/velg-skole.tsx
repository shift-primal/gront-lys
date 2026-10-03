import { createFileRoute, redirect } from '@tanstack/react-router'
import { mySchools } from '#/features/account/landing'
import { SchoolPicker } from '#/features/account/school-picker'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'

export const Route = createFileRoute('/velg-skole')({
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const schools = await mySchools({ data: {} })
    if (!schools.ok) {
      throw redirect({ to: '/logg-inn', search: { til: location.href } })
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
