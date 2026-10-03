import { createFileRoute } from '@tanstack/react-router'
import { NoSchool } from '#/features/account/no-school'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'

export const Route = createFileRoute('/ingen-skole')({
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  component: () => (
    <PageFrame signedIn>
      <NoSchool />
    </PageFrame>
  ),
})
