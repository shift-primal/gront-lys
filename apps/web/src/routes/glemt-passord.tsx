import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { ForgotPage } from '#/features/auth/forgot-page'
import { PageFrame } from '#/features/shell/page-frame'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/glemt-passord')({
  head: () => pageHead(m.forgot_title()),
  component: () => (
    <PageFrame>
      <ForgotPage />
    </PageFrame>
  ),
})
