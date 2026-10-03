import { createFileRoute } from '@tanstack/react-router'
import { ForgotPage } from '#/features/auth/forgot-page'
import { PageFrame } from '#/features/shell/page-frame'

export const Route = createFileRoute('/glemt-passord')({
  component: () => (
    <PageFrame>
      <ForgotPage />
    </PageFrame>
  ),
})
