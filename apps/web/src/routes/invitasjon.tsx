import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { InvitePage } from '#/features/invite/invite-page'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

// A public page (spec 0008, AC-10). The token is in the fragment, so the server never sees it;
// no referrer and no caching all the same, like the password reset page.
export const Route = createFileRoute('/invitasjon')({
  headers: () => ({
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  }),
  head: () =>
    pageHead(m.invite_title(), [{ name: 'referrer', content: 'no-referrer' }]),
  component: Invite,
})

function Invite() {
  return (
    <PageFrame>
      <InvitePage />
    </PageFrame>
  )
}
