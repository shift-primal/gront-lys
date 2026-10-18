import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { pageHead } from '#/features/shell/page-head'
import { getMyTeacherCard } from '#/features/teachers/server'
import { TeacherCardPage } from '#/features/teachers/teacher-card'

// "Mitt lærerkort" (spec 0013, AC-1): the signed in teacher's or deputy's own card. Office has
// none and gets the not found page.
export const Route = createFileRoute('/s/$schoolSlug/mitt-laererkort')({
  head: () => pageHead(m.nav_my_card()),
  loader: async ({ params, context }) => {
    if (!context.school) return undefined
    const answer = await getMyTeacherCard({
      data: { slug: params.schoolSlug },
    })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: MyCard,
})

function MyCard() {
  const card = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!card) return null
  return <TeacherCardPage schoolSlug={schoolSlug} card={card} />
}
