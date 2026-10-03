import { createFileRoute, redirect } from '@tanstack/react-router'
import { AccountPage } from '#/features/account/account-page'
import { mySessions } from '#/features/account/sessions'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'

export const Route = createFileRoute('/konto')({
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const sessions = await mySessions({ data: {} })
    if (!sessions.ok) {
      throw redirect({ to: '/logg-inn', search: { til: location.href } })
    }
    return sessions.value
  },
  component: Account,
})

function Account() {
  return (
    <PageFrame signedIn>
      <AccountPage sessions={Route.useLoaderData()} />
    </PageFrame>
  )
}
