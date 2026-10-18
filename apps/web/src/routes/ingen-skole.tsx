import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { NoSchool } from '#/features/account/no-school'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/ingen-skole')({
  head: () => pageHead(m.no_school_title()),
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  component: () => (
    <PageFrame signedIn>
      <NoSchool />
    </PageFrame>
  ),
})
