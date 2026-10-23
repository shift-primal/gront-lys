import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { getReadiness } from '#/features/readiness/server'
import { pageHead } from '#/features/shell/page-head'
import { UnsavedScope } from '#/features/shell/unsaved-scope'
import { getTeacherCard } from '#/features/teachers/server'
import { TeacherNotFound } from '#/features/teachers/split-view'
import { TeacherCardPage } from '#/features/teachers/teacher-card'

// One teacher card (spec 0013): the faglig leder on any card, beside the list from 1024px (spec
// 0032, AC-16), a teacher or deputy on their own. Anyone else, and a member id that is no card in
// this school, gets the same not found, in the card's pane (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/laerere/_liste/$memberId')(
  {
    head: () => pageHead(m.teachers_card_title()),
    loader: async ({ params, context }) => {
      if (!context.school) return undefined
      const answer = await getTeacherCard({
        data: { slug: params.schoolSlug, memberId: params.memberId },
      })
      if (!answer.ok) throw notFound()
      // The board's verdict on this person, for the faglig leder (who alone may list cards).
      const board = answer.value.canList
        ? await getReadiness({ data: { slug: params.schoolSlug } })
        : undefined
      const readiness = board?.ok
        ? board.value.people.find((p) => p.memberId === params.memberId)
        : undefined
      return { card: answer.value, readiness }
    },
    notFoundComponent: TeacherNotFound,
    component: TeacherCard,
  },
)

function TeacherCard() {
  const loaded = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!loaded) return null
  const { card, readiness } = loaded
  // Keyed by the person: another row is another card, with its own sections and edit state.
  return (
    <UnsavedScope key={card.memberId}>
      <TeacherCardPage
        schoolSlug={schoolSlug}
        card={card}
        readiness={readiness}
      />
    </UnsavedScope>
  )
}
