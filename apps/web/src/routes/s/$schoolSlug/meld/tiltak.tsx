import { followUp } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { FollowUpPage } from '#/features/cases/follow-up-page'
import { followUpOptions } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

// `fra` names the case "Opprett tiltak" was opened from (spec 0019, AC-10), and `vedtak` the
// meeting decision it was opened on (spec 0020, AC-8); anything but an id is left out, so the
// form opens empty, or without the decision.
const search = z.object({
  fra: z.uuid().optional().catch(undefined),
  vedtak: z.uuid().optional().catch(undefined),
})

// "Nytt tiltak" (spec 0019, AC-2), only for the roles that may create a follow up; the server
// checks again on save. From a case the creator cannot see, or does not lead, it is not found, and
// so is a decision that is no decision of that meeting or already has its follow up (AC-9).
export const Route = createFileRoute('/s/$schoolSlug/meld/tiltak')({
  head: () => pageHead(m.follow_up_new_title()),
  validateSearch: search,
  loaderDeps: ({ search }) => ({
    fra: search.fra,
    vedtak: search.fra ? search.vedtak : undefined,
  }),
  loader: async ({ params, context, deps }) => {
    if (!context.school) return undefined
    if (!followUp.creators.includes(context.school.role)) throw notFound()
    const options = await followUpOptions({
      data: {
        slug: params.schoolSlug,
        sourceCaseId: deps.fra,
        sourceEventId: deps.vedtak,
      },
    })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: NewFollowUp,
})

function NewFollowUp() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!options) return null
  return (
    <FollowUpPage
      // A new source is a new form, with its own id and prefill.
      key={`${options.source?.caseId ?? 'none'}-${options.source?.decisionEventId ?? ''}`}
      schoolSlug={schoolSlug}
      members={options.members}
      teachers={options.teachers}
      classes={options.classes}
      creatorMemberId={options.creatorMemberId}
      today={options.today}
      source={options.source}
    />
  )
}
