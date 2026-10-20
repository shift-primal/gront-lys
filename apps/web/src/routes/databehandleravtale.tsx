import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { DpaPage } from '#/features/public/dpa-page'
import { publicHead } from '#/features/public/head'

export const Route = createFileRoute('/databehandleravtale')({
  head: ({ match }) =>
    publicHead({
      path: '/databehandleravtale',
      page: m.processing_title(),
      description: m.processing_description(),
      config: match.context.clientConfig,
    }),
  component: DpaPage,
})
