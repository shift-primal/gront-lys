import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { PlanPage } from '#/features/planning/plan-page'
import { planSearch } from '#/features/planning/search'
import { getPlan } from '#/features/planning/server'
import { pageHead } from '#/features/shell/page-head'

// "Årsplan" (spec 0025, AC-13): the faglig leder's plan for the year in `ar`, the current Oslo
// year by default. Everyone else gets the not found page until "Min plan" (AC-11). Only the year
// reloads; "Lærer" and "Status" filter the lines already loaded, and the page is not keyed by
// them, so focus stays on a filter.
export const Route = createFileRoute('/s/$schoolSlug/arsplan/')({
  head: () => pageHead(m.plan_title()),
  validateSearch: planSearch,
  loaderDeps: ({ search }) => ({ ar: search.ar }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await getPlan({
      data: { slug: params.schoolSlug, year: deps.ar },
    })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: AnnualPlan,
})

function AnnualPlan() {
  const view = Route.useLoaderData()
  const search = Route.useSearch()
  const { schoolSlug } = Route.useParams()
  if (!view) return null
  return <PlanPage schoolSlug={schoolSlug} view={view} search={search} />
}
