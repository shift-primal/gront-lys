import { createFileRoute, notFound } from '@tanstack/react-router'
import {
  meetingFiltersOf,
  meetingListSearch,
} from '#/features/meetings/list-words'
import { MeetingListPage } from '#/features/meetings/meeting-list-page'
import { listMeetings } from '#/features/meetings/server'

// "Møter" (spec 0020, AC-14), for every role: "Kommende" or "Tidligere", the meetings the viewer
// may see. The tab and the filters live in the URL.
export const Route = createFileRoute('/s/$schoolSlug/moter/')({
  validateSearch: meetingListSearch,
  loaderDeps: ({ search }) => meetingFiltersOf(search),
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params, context, deps }) => {
      if (!context.school) return undefined
      const answer = await listMeetings({
        data: { slug: params.schoolSlug, ...deps },
      })
      if (!answer.ok) throw notFound()
      return answer.value
    },
  },
  component: Meetings,
})

function Meetings() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  return (
    <MeetingListPage
      key={JSON.stringify(list.filters)}
      schoolSlug={schoolSlug}
      list={list}
    />
  )
}
