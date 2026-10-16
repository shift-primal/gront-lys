import { createFileRoute, redirect } from '@tanstack/react-router'
import { myTwoFactor } from '#/features/account/two-factor'
import { TwoFactorPage } from '#/features/account/two-factor-page'
import { requireAccount } from '#/features/auth/guard'
import { PageFrame } from '#/features/shell/page-frame'

// Two factor setup (spec 0014, AC-1, AC-2, AC-4). Open to an account that still has to set it
// up: every school and admin page sends such an account here.
export const Route = createFileRoute('/konto/to-trinn')({
  beforeLoad: async ({ location }) => {
    await requireAccount(location)
  },
  loader: async ({ location }) => {
    const state = await myTwoFactor({ data: {} })
    if (!state.ok) {
      throw redirect({ to: '/logg-inn', search: { til: location.href } })
    }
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
