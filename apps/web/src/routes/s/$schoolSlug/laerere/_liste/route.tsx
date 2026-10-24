import { createFileRoute, notFound } from '@tanstack/react-router'
import { readinessSummary } from '#/features/readiness/server'
import { teacherFiltersOf, teacherListSearch } from '#/features/teachers/search'
import { listTeachers } from '#/features/teachers/server'
import { TeacherSplit } from '#/features/teachers/split-view'

// The teacher list and a card beside it (spec 0032, AC-16): `/laerere` is the list, a card at
// `/laerere/$memberId` sits beside it from 1024px and keeps the list's search. Only the faglig leder
// has the list (spec 0013, AC-1); a teacher or deputy opening their own card gets it alone. Klasser
// and Godkjenninger stay full pages outside this layout.
export const Route = createFileRoute('/s/$schoolSlug/laerere/_liste')({
  validateSearch: teacherListSearch,
  loaderDeps: ({ search }) => teacherFiltersOf(search),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    if (context.school.role !== 'faglig_leder') return { list: undefined }
    const [answer, summary] = await Promise.all([
      listTeachers({ data: { slug: params.schoolSlug, ...deps } }),
      // Only the tab's count: a failure here must not take the list down (issue 164).
      readinessSummary({ data: { slug: params.schoolSlug } }).catch(
        () => undefined,
      ),
    ])
    if (!answer.ok) throw notFound()
    return {
      list: {
        ...answer.value,
        // The "Klasser" tab's count (spec 0022, AC-9).
        red: summary?.ok ? summary.value.counts.red : 0,
        filters: deps,
      },
    }
  },
  component: Teachers,
})

function Teachers() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!data) return null
  return <TeacherSplit schoolSlug={schoolSlug} list={data.list} />
}
