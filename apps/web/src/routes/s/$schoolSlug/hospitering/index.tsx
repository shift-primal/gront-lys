import { hospitering } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { HospiteringListPage } from '#/features/hospitering/hospitering-list-page'
import {
  hospiteringFiltersOf,
  hospiteringListSearch,
} from '#/features/hospitering/list-words'
import { listHospitering } from '#/features/hospitering/server'
import { pageHead } from '#/features/shell/page-head'

// "Hospitering" (spec 0026, AC-8), for every role but office, which is never on one: "Kommende"
// or "Tidligere", the hospiteringer the viewer may see. The tab and the filters live in the URL.
export const Route = createFileRoute('/s/$schoolSlug/hospitering/')({
  head: () => pageHead(m.hospiterings_title()),
  validateSearch: hospiteringListSearch,
  loaderDeps: ({ search }) => hospiteringFiltersOf(search),
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params, context, deps }) => {
      if (!context.school) return undefined
      if (!hospitering.creators.includes(context.school.role)) throw notFound()
      const answer = await listHospitering({
        data: { slug: params.schoolSlug, ...deps },
      })
      if (!answer.ok) throw notFound()
      return answer.value
    },
  },
  component: Hospiteringer,
})

function Hospiteringer() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  return <HospiteringListPage schoolSlug={schoolSlug} list={list} />
}
