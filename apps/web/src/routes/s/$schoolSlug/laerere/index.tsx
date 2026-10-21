import {
  authorisableClassSchema,
  teacherListStatusSchema,
} from '@gront-lys/core/people'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { readinessSummary } from '#/features/readiness/server'
import { pageHead } from '#/features/shell/page-head'
import { listTeachers } from '#/features/teachers/server'
import { TeacherListPage } from '#/features/teachers/teacher-list'

// Search, filters, order and page live in the URL, so a reload or the back button keeps them
// (AC-3; the class filter is spec 0015, AC-12; the order spec 0030, AC-10).
const search = z.object({
  sok: z.string().trim().max(100).optional().catch(undefined),
  status: teacherListStatusSchema.optional().catch(undefined),
  side: z.coerce.number().int().min(1).optional().catch(undefined),
  klasse: authorisableClassSchema.optional().catch(undefined),
  sorter: z.literal('regodkjenning').optional().catch(undefined),
})

// The faglig leder's teacher list (spec 0013). Anyone else gets the not found page (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/laerere/')({
  head: () => pageHead(m.teachers_title()),
  validateSearch: search,
  loaderDeps: ({ search: { sok, status, side, klasse, sorter } }) => ({
    q: sok || undefined,
    status: status ?? 'current',
    page: side ?? 1,
    classCode: klasse,
    sort: sorter === 'regodkjenning' ? ('period' as const) : ('name' as const),
  }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const [answer, summary] = await Promise.all([
      listTeachers({ data: { slug: params.schoolSlug, ...deps } }),
      // Only the tab's count: a failure here must not take the list down (issue 164).
      readinessSummary({ data: { slug: params.schoolSlug } }).catch(
        () => undefined,
      ),
    ])
    if (!answer.ok) throw notFound()
    return {
      ...answer.value,
      // The "Klasser" tab's count (spec 0022, AC-9).
      red: summary?.ok ? summary.value.red : 0,
      q: deps.q,
      status: deps.status,
      classCode: deps.classCode,
      sort: deps.sort,
    }
  },
  component: Teachers,
})

function Teachers() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!data) return null
  return (
    <TeacherListPage
      schoolSlug={schoolSlug}
      rows={data.rows}
      page={data.page}
      pageCount={data.pageCount}
      q={data.q}
      status={data.status}
      classCode={data.classCode}
      sort={data.sort}
      classChoices={data.classChoices}
      red={data.red}
    />
  )
}
