import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { myTwoFactor } from '#/features/account/two-factor'
import { TwoFactorPage } from '#/features/account/two-factor-page'
import { refusedRedirect, requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

// Two factor setup (spec 0014, AC-1, AC-2, AC-4). Open to an account that still has to set it
// up: every school and admin page sends such an account here.
export const Route = createFileRoute('/konto/to-trinn')({
  head: () => pageHead(m.two_factor_title()),
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const state = await myTwoFactor({ data: {} })
    if (!state.ok) refusedRedirect(state.error, location)
    return state.value
  },
  component: TwoFactor,
})

function TwoFactor() {
  return (
    <PageFrame signedIn>
      <TwoFactorPage state={Route.useLoaderData()} />
    </PageFrame>
  )
}
