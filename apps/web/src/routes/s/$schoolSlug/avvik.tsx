import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { DeviationListPage } from '#/features/cases/list-page'
import { deviationListSearch, filtersOf } from '#/features/cases/list-words'
import { listDeviations } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

// The deviation list (spec 0018, AC-13 to AC-16), for every role. The filters live in the URL;
// the page cursor does not, so going back shows the first page again (AC-14).
export const Route = createFileRoute('/s/$schoolSlug/avvik')({
  head: () => pageHead(m.deviations_title()),
  validateSearch: deviationListSearch,
  loaderDeps: ({ search }) => filtersOf(search),
  loader: {
    // A work list, so it waits for fresh rows instead of showing the cached page first.
    staleReloadMode: 'blocking',
    handler: async ({ params, context, deps }) => {
      // A paused school shows its notice from the layout; there is nothing to load.
      if (!context.school) return undefined
      const answer = await listDeviations({
        data: { slug: params.schoolSlug, ...deps },
      })
      if (!answer.ok) throw notFound()
      return answer.value
    },
  },
  component: Deviations,
})

function Deviations() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  // Not keyed by the filters: rows "Vis flere" added belong to the page they came from and are
  // dropped with it, and a filter keeps focus while the list reloads under it.
  return <DeviationListPage schoolSlug={schoolSlug} list={list} />
}
