import { createFileRoute, notFound } from '@tanstack/react-router'
import { SchoolInfoPage } from '#/features/school-info/school-page'
import { getSchoolInfo } from '#/features/school-info/server'

// The faglig leder's school page (spec 0011). Anyone else gets the not found page (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/skole')({
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await getSchoolInfo({ data: { slug: params.schoolSlug } })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: School,
})

function School() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!data) return null
  return (
    <SchoolInfoPage
      schoolSlug={schoolSlug}
      info={data.info}
      classes={data.classes}
      addableClasses={data.addableClasses}
      today={data.today}
      readOnly={data.readOnly}
    />
  )
}
