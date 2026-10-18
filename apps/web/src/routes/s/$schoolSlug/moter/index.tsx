import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import {
  meetingFiltersOf,
  meetingListSearch,
} from '#/features/meetings/list-words'
import { MeetingListPage } from '#/features/meetings/meeting-list-page'
import { listMeetings } from '#/features/meetings/server'
import { pageHead } from '#/features/shell/page-head'

// "Møter" (spec 0020, AC-14), for every role: "Kommende" or "Tidligere", the meetings the viewer
// may see. The tab and the filters live in the URL.
export const Route = createFileRoute('/s/$schoolSlug/moter/')({
  head: () => pageHead(m.meetings_title()),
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
  // Not keyed by the filters: rows "Vis flere" added belong to the page they came from and are
  // dropped with it, and a filter keeps focus while the list reloads under it.
  return <MeetingListPage schoolSlug={schoolSlug} list={list} />
}
