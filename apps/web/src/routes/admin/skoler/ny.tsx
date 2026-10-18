import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { NewSchoolPage } from '#/features/admin/new-school-page'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/admin/skoler/ny')({
  head: () => pageHead(m.school_new_title()),
  component: NewSchoolPage,
})
