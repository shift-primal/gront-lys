import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { DpaPage } from '#/features/public/dpa-page'
import { publicHead } from '#/features/public/head'

export const Route = createFileRoute('/databehandleravtale')({
  head: ({ match }) =>
    publicHead({
      path: '/databehandleravtale',
      title: m.page_title({ page: m.processing_title() }),
      description: m.processing_description(),
      environment: match.context.clientConfig.environment,
    }),
  component: DpaPage,
})
