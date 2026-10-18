import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { AccountPage } from '#/features/account/account-page'
import { myEmailChange } from '#/features/account/email-change'
import { mySessions } from '#/features/account/sessions'
import { myTwoFactor } from '#/features/account/two-factor'
import { refusedRedirect, requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/konto/')({
  head: () => pageHead(m.account_title()),
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const [sessions, twoFactor, email] = await Promise.all([
      mySessions({ data: {} }),
      myTwoFactor({ data: {} }),
      myEmailChange({ data: {} }),
    ])
    if (!sessions.ok) refusedRedirect(sessions.error, location)
    if (!twoFactor.ok) refusedRedirect(twoFactor.error, location)
    if (!email.ok) refusedRedirect(email.error, location)
    return {
      sessions: sessions.value,
      twoFactor: twoFactor.value,
      email: email.value,
    }
  },
  component: Account,
})

function Account() {
  const { sessions, twoFactor, email } = Route.useLoaderData()
  return (
    <PageFrame signedIn>
      <AccountPage
        sessions={sessions}
        twoFactorOn={twoFactor.enabled}
        email={email}
      />
    </PageFrame>
  )
}
