import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { FollowUpListPage } from '#/features/cases/follow-up-list-page'
import {
  followUpFiltersOf,
  followUpListSearch,
} from '#/features/cases/list-words'
import { listFollowUps } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

// The follow up list (spec 0019, AC-12), for every role. The filters live in the URL; "Gjelder"
// left out means the viewer's default, which the server knows from the role.
export const Route = createFileRoute('/s/$schoolSlug/tiltak/')({
  head: () => pageHead(m.follow_ups_title()),
  validateSearch: followUpListSearch,
  loaderDeps: ({ search }) => followUpFiltersOf(search),
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params, context, deps }) => {
      if (!context.school) return undefined
      const answer = await listFollowUps({
        data: { slug: params.schoolSlug, ...deps },
      })
      if (!answer.ok) throw notFound()
      return answer.value
    },
  },
  component: FollowUps,
})

function FollowUps() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  // Not keyed by the filters: rows "Vis flere" added belong to the page they came from and are
  // dropped with it, and a filter keeps focus while the list reloads under it.
  return <FollowUpListPage schoolSlug={schoolSlug} list={list} />
}
