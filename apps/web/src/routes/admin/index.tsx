import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { SchoolList } from '#/features/admin/school-list'
import { listSchools } from '#/features/admin/server'
import { pageHead } from '#/features/shell/page-head'

const search = z.object({
  side: z.coerce.number().int().min(1).optional().catch(undefined),
})

export const Route = createFileRoute('/admin/')({
  head: () => pageHead(m.admin_title()),
  validateSearch: search,
  loaderDeps: ({ search: { side } }) => ({ page: side ?? 1 }),
  loader: async ({ deps }) => {
    const answer = await listSchools({ data: { page: deps.page } })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: Admin,
})

function Admin() {
  return <SchoolList {...Route.useLoaderData()} />
}
