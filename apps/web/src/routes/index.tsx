import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { accountLanding } from '#/features/account/landing'
import { landingHref } from '#/features/auth/guard'
import { publicHead } from '#/features/public/head'
import { LandingPage } from '#/features/public/landing-page'

// `/`: signed in goes to the landing target (spec 0006, AC-5); signed out sees the public
// landing page (spec 0027, AC-1).
export const Route = createFileRoute('/')({
  beforeLoad: async () => {
    const landing = await accountLanding({ data: {} })
    if (landing.ok) throw redirect({ href: landingHref(landing.value) })
  },
  head: ({ match }) =>
    publicHead({
      path: '/',
      title: m.page_title({ page: m.public_landing_title() }),
      description: m.public_landing_description(),
      environment: match.context.clientConfig.environment,
    }),
  component: LandingPage,
})
