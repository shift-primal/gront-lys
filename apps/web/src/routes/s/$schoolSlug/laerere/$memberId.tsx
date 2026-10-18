import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageHead } from '#/features/shell/page-head'
import { getTeacherCard } from '#/features/teachers/server'
import { TeacherCardPage } from '#/features/teachers/teacher-card'

// One teacher card (spec 0013): the faglig leder on any card, a teacher or deputy on their own.
// Anyone else, and a member id that is no card in this school, gets the not found page (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/laerere/$memberId')({
  head: () => pageHead(m.teachers_card_title()),
  loader: async ({ params, context }) => {
    if (!context.school) return undefined
    const answer = await getTeacherCard({
      data: { slug: params.schoolSlug, memberId: params.memberId },
    })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: TeacherCard,
})

function TeacherCard() {
  const card = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!card) return null
  return <TeacherCardPage schoolSlug={schoolSlug} card={card} />
}
