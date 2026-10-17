import { createFileRoute, notFound } from '@tanstack/react-router'
import { FollowUpListPage } from '#/features/cases/follow-up-list-page'
import {
  followUpFiltersOf,
  followUpListSearch,
} from '#/features/cases/list-words'
import { listFollowUps } from '#/features/cases/server'

// The follow up list (spec 0019, AC-12), for every role. The filters live in the URL; "Gjelder"
// left out means the viewer's default, which the server knows from the role.
export const Route = createFileRoute('/s/$schoolSlug/tiltak/')({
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
  return (
    <FollowUpListPage
      key={JSON.stringify(list.filters)}
      schoolSlug={schoolSlug}
      list={list}
    />
  )
}
