import { meeting } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { NewMeetingPage } from '#/features/meetings/new-meeting-page'
import { meetingOptions } from '#/features/meetings/server'
import { pageHead } from '#/features/shell/page-head'

// `fra` names the deviation "Ta opp i møte" was opened from (spec 0020, AC-13); anything but an
// id is left out, so the form opens empty.
const search = z.object({ fra: z.uuid().optional().catch(undefined) })

// "Nytt møte" (spec 0020, AC-3), only for the roles that may create a meeting; the server checks
// again on save. From a case the organiser cannot see, or does not lead, or that spawns no
// meetings, it is not found.
export const Route = createFileRoute('/s/$schoolSlug/meld/mote')({
  head: () => pageHead(m.meeting_new_title()),
  validateSearch: search,
  loaderDeps: ({ search }) => ({ fra: search.fra }),
  loader: async ({ params, context, deps }) => {
    if (!context.school) return undefined
    if (!meeting.creators.includes(context.school.role)) throw notFound()
    const options = await meetingOptions({
      data: { slug: params.schoolSlug, sourceCaseId: deps.fra },
    })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: NewMeeting,
})

function NewMeeting() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!options) return null
  return (
    <NewMeetingPage
      // A new source is a new form, with its own id and prefill.
      key={options.source?.caseId ?? 'none'}
      schoolSlug={schoolSlug}
      options={options}
    />
  )
}
