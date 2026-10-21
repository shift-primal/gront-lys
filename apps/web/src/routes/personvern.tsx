import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { publicHead } from '#/features/public/head'
import { PrivacyPage } from '#/features/public/privacy-page'

export const Route = createFileRoute('/personvern')({
  head: ({ match }) =>
    publicHead({
      path: '/personvern',
      page: m.privacy_title(),
      description: m.privacy_description(),
      config: match.context.clientConfig,
    }),
  component: PrivacyPage,
})
