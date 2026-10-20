import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { publicHead } from '#/features/public/head'
import { TermsPage } from '#/features/public/terms-page'

export const Route = createFileRoute('/vilkar')({
  head: ({ match }) =>
    publicHead({
      path: '/vilkar',
      title: m.page_title({ page: m.terms_title() }),
      description: m.terms_description(),
      environment: match.context.clientConfig.environment,
    }),
  component: TermsPage,
})
