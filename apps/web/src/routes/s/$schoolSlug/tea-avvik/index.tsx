import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageHead } from '#/features/shell/page-head'
import { TeaListPage } from '#/features/tea/list-page'
import { teaListFiltersOf, teaListSearch } from '#/features/tea/list-words'
import { listTeaDeviations } from '#/features/tea/server'

// "TEA-avvik" (spec 0021, AC-10), for every role. The filters live in the URL; the page cursor
// does not, so going back shows the first page again.
export const Route = createFileRoute('/s/$schoolSlug/tea-avvik/')({
  head: () => pageHead(m.tea_list_title()),
  validateSearch: teaListSearch,
  loaderDeps: ({ search }) => teaListFiltersOf(search),
  loader: {
    // A work list, so it waits for fresh rows instead of showing the cached page first.
    staleReloadMode: 'blocking',
    handler: async ({ params, context, deps }) => {
      // A paused school shows its notice from the layout; there is nothing to load.
      if (!context.school) return undefined
      const answer = await listTeaDeviations({
        data: { slug: params.schoolSlug, ...deps },
      })
      if (!answer.ok) throw notFound()
      return answer.value
    },
  },
  component: TeaDeviations,
})

function TeaDeviations() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  // Not keyed by the filters: rows "Vis flere" added belong to the page they came from and are
  // dropped with it, and a filter keeps focus while the list reloads under it.
  return <TeaListPage schoolSlug={schoolSlug} list={list} />
}
