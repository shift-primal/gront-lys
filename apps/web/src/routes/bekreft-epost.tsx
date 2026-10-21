import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { ConfirmEmailPage } from '#/features/account/confirm-email-page'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

const search = z.object({ token: z.string().optional().catch(undefined) })

// An email change link (spec 0014, AC-10). Like the reset link, its token stays out of logs and
// referrers: the page is served with `Referrer-Policy: no-referrer`, and the token leaves the
// address bar as soon as it is read.
export const Route = createFileRoute('/bekreft-epost')({
  validateSearch: search,
  // No caching either: the token is in the address the page was served for (issue 164).
  headers: () => ({
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  }),
  head: () =>
    pageHead(m.confirm_email_title(), [
      { name: 'referrer', content: 'no-referrer' },
    ]),
  component: ConfirmEmail,
})

function ConfirmEmail() {
  const router = useRouter()
  const { token: fromUrl } = Route.useSearch()
  const [token] = useState(fromUrl)

  useEffect(() => {
    if (!fromUrl) return
    void router.navigate({ to: '/bekreft-epost', search: {}, replace: true })
  }, [fromUrl, router])

  return (
    <PageFrame>
      <ConfirmEmailPage token={token} />
    </PageFrame>
  )
}
