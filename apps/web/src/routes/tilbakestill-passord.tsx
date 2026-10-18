import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { ResetPage } from '#/features/auth/reset-page'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

const search = z.object({ token: z.string().optional().catch(undefined) })

// The reset token stays out of logs and referrers (spec 0006, AC-8): the page is served with
// `Referrer-Policy: no-referrer`, and the token leaves the address bar as soon as it is read.
export const Route = createFileRoute('/tilbakestill-passord')({
  validateSearch: search,
  headers: () => ({ 'Referrer-Policy': 'no-referrer' }),
  head: () =>
    pageHead(m.reset_title(), [{ name: 'referrer', content: 'no-referrer' }]),
  component: Reset,
})

function Reset() {
  const router = useRouter()
  const { token: fromUrl } = Route.useSearch()
  const [token] = useState(fromUrl)

  useEffect(() => {
    if (!fromUrl) return
    void router.navigate({
      to: '/tilbakestill-passord',
      search: {},
      replace: true,
    })
  }, [fromUrl, router])

  return (
    <PageFrame>
      <ResetPage token={token} />
    </PageFrame>
  )
}
