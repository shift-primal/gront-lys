import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, redirect, useLocation } from '@tanstack/react-router'
import { z } from 'zod'
import { accountLanding } from '#/features/account/landing'
import { landingHref, returnPath } from '#/features/auth/guard'
import { SignInPage } from '#/features/auth/sign-in-page'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

const search = z.object({
  til: z.string().optional().catch(undefined),
  melding: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/logg-inn')({
  head: () => pageHead(m.sign_in_title()),
  validateSearch: search,
  // Signed in already: honour a safe `til`, else the landing target (AC-5).
  beforeLoad: async ({ search: { til } }) => {
    const landing = await accountLanding({ data: {} })
    if (landing.ok) {
      throw redirect({ href: returnPath(til) ?? landingHref(landing.value) })
    }
  },
  component: SignIn,
})

function SignIn() {
  const { til, melding } = Route.useSearch()
  const email = useLocation({ select: (l) => l.state.inviteEmail })
  return (
    <PageFrame>
      <SignInPage til={returnPath(til)} melding={melding} email={email} />
    </PageFrame>
  )
}
