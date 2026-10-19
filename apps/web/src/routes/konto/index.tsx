import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AccountPage } from '#/features/account/account-page'
import { myEmailChange } from '#/features/account/email-change'
import { listMyAccountEvents } from '#/features/account/events'
import { mySessions } from '#/features/account/sessions'
import { myTwoFactor } from '#/features/account/two-factor'
import { refusedRedirect, requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

// `hendelser` is the page of "Hendelser på kontoen" (spec 0016, AC-11); a malformed value shows
// the first page.
const search = z.object({
  hendelser: z.string().max(200).optional().catch(undefined),
})

export const Route = createFileRoute('/konto/')({
  head: () => pageHead(m.account_title()),
  validateSearch: search,
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loaderDeps: ({ search: { hendelser } }) => ({ cursor: hendelser }),
  loader: async ({ location, deps }) => {
    const [sessions, twoFactor, email, events] = await Promise.all([
      mySessions({ data: {} }),
      myTwoFactor({ data: {} }),
      myEmailChange({ data: {} }),
      listMyAccountEvents({ data: { cursor: deps.cursor } }),
    ])
    if (!sessions.ok) refusedRedirect(sessions.error, location)
    if (!twoFactor.ok) refusedRedirect(twoFactor.error, location)
    if (!email.ok) refusedRedirect(email.error, location)
    if (!events.ok) refusedRedirect(events.error, location)
    return {
      sessions: sessions.value,
      twoFactor: twoFactor.value,
      email: email.value,
      events: events.value,
      eventsPaged: deps.cursor !== undefined,
    }
  },
  component: Account,
})

function Account() {
  const { sessions, twoFactor, email, events, eventsPaged } =
    Route.useLoaderData()
  return (
    <PageFrame signedIn>
      <AccountPage
        sessions={sessions}
        twoFactorOn={twoFactor.enabled}
        email={email}
        events={events}
        eventsPaged={eventsPaged}
      />
    </PageFrame>
  )
}
