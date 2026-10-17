import { meeting } from '@gront-lys/core/cases'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { NewMeetingPage } from '#/features/meetings/new-meeting-page'
import { meetingOptions } from '#/features/meetings/server'

// "Nytt møte" (spec 0020, AC-3), only for the roles that may create a meeting; the server checks
// again on save.
export const Route = createFileRoute('/s/$schoolSlug/moter/ny')({
  loader: async ({ params, context }) => {
    if (!context.school) return undefined
    if (!meeting.creators.includes(context.school.role)) throw notFound()
    const options = await meetingOptions({ data: { slug: params.schoolSlug } })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: NewMeeting,
})

function NewMeeting() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!options) return null
  return <NewMeetingPage schoolSlug={schoolSlug} options={options} />
}
