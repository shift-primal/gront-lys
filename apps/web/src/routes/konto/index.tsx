import { createFileRoute, redirect } from '@tanstack/react-router'
import { AccountPage } from '#/features/account/account-page'
import { mySessions } from '#/features/account/sessions'
import { myTwoFactor } from '#/features/account/two-factor'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'

export const Route = createFileRoute('/konto/')({
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const [sessions, twoFactor] = await Promise.all([
      mySessions({ data: {} }),
      myTwoFactor({ data: {} }),
    ])
    if (!sessions.ok || !twoFactor.ok) {
      throw redirect({ to: '/logg-inn', search: { til: location.href } })
    }
    return { sessions: sessions.value, twoFactor: twoFactor.value }
  },
  component: Account,
})

function Account() {
  const { sessions, twoFactor } = Route.useLoaderData()
  return (
    <PageFrame signedIn>
      <AccountPage sessions={sessions} twoFactorOn={twoFactor.enabled} />
    </PageFrame>
  )
}
