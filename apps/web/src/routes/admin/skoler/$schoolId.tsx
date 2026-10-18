import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { SchoolAdminPage } from '#/features/admin/school-page'
import { getSchoolAdmin } from '#/features/admin/server'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/admin/skoler/$schoolId')({
  head: () => pageHead(m.admin_school_page_title()),
  loader: async ({ params }) => {
    // An id that is no uuid is as unknown as any other id.
    if (!z.uuid().safeParse(params.schoolId).success) throw notFound()
    const answer = await getSchoolAdmin({ data: { schoolId: params.schoolId } })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: School,
})

function School() {
  return <SchoolAdminPage school={Route.useLoaderData()} />
}
