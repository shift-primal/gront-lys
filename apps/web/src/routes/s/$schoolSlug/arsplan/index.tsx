import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { MyPlanPage } from '#/features/planning/my-plan-page'
import { PlanPage } from '#/features/planning/plan-page'
import { planSearch } from '#/features/planning/search'
import { getMyPlan, getPlan } from '#/features/planning/server'
import { pageHead } from '#/features/shell/page-head'

// "Årsplan" (spec 0025, AC-11, AC-13): the faglig leder's plan for the year in `ar`, the current
// Oslo year by default, and "Min plan" on the same route for a teacher or deputy lead. Office gets
// the not found page. Only the year reloads; "Lærer" and "Status" filter the lines already
// loaded, and the page is not keyed by them, so focus stays on a filter.
export const Route = createFileRoute('/s/$schoolSlug/arsplan/')({
  validateSearch: planSearch,
  loaderDeps: ({ search }) => ({ ar: search.ar }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const data = { slug: params.schoolSlug, year: deps.ar }
    if (context.school.role === 'faglig_leder') {
      const answer = await getPlan({ data })
      if (!answer.ok) throw notFound()
      return { kind: 'leader' as const, view: answer.value }
    }
    const answer = await getMyPlan({ data })
    if (!answer.ok) throw notFound()
    return { kind: 'mine' as const, view: answer.value }
  },
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.kind === 'mine' ? m.plan_mine_title() : m.plan_title(),
    ),
  component: AnnualPlan,
})

function AnnualPlan() {
  const loaded = Route.useLoaderData()
  const search = Route.useSearch()
  const { schoolSlug } = Route.useParams()
  if (!loaded) return null
  return loaded.kind === 'leader' ? (
    <PlanPage schoolSlug={schoolSlug} view={loaded.view} search={search} />
  ) : (
    <MyPlanPage schoolSlug={schoolSlug} view={loaded.view} />
  )
}
