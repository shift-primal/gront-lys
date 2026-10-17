import { followUp } from '@gront-lys/core/cases'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { FollowUpPage } from '#/features/cases/follow-up-page'
import { followUpOptions } from '#/features/cases/server'

// "Nytt tiltak" (spec 0019, AC-2), only for the roles that may create a follow up; the server
// checks again on save.
export const Route = createFileRoute('/s/$schoolSlug/tiltak/ny')({
  loader: async ({ params, context }) => {
    if (!context.school) return undefined
    if (!followUp.creators.includes(context.school.role)) throw notFound()
    const options = await followUpOptions({ data: { slug: params.schoolSlug } })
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
      schoolSlug={schoolSlug}
      members={options.members}
      teachers={options.teachers}
      classes={options.classes}
      creatorMemberId={options.creatorMemberId}
      today={options.today}
    />
  )
}
