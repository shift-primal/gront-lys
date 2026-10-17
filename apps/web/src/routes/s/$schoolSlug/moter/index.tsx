import { createFileRoute, notFound } from '@tanstack/react-router'
import { MeetingListPage } from '#/features/meetings/meeting-list-page'
import { listMeetings } from '#/features/meetings/server'

// "Møter" (spec 0020, AC-14), for every role: "Kommende", every open meeting the viewer may see.
export const Route = createFileRoute('/s/$schoolSlug/moter/')({
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params, context }) => {
      if (!context.school) return undefined
      const answer = await listMeetings({ data: { slug: params.schoolSlug } })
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
  return <MeetingListPage schoolSlug={schoolSlug} list={list} />
}
