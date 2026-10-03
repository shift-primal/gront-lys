import { createFileRoute, redirect } from '@tanstack/react-router'
import { accountLanding } from '#/features/account/landing'
import { landingHref } from '#/features/auth/guard'

// `/` has no page of its own: signed out goes to /logg-inn, signed in to the landing target
// (spec 0006, AC-5). #35 replaces the signed out branch with the public landing page.
export const Route = createFileRoute('/')({
  beforeLoad: async () => {
    const landing = await accountLanding({ data: {} })
    if (!landing.ok) throw redirect({ to: '/logg-inn' })
    throw redirect({ href: landingHref(landing.value) })
  },
})
