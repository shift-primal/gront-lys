import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { loadToday } from '#/features/inbox/load-today'
import { TodayPage } from '#/features/inbox/today-page'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/s/$schoolSlug/i-dag')({
  head: () => pageHead(m.today_title()),
  loader: {
    // I dag is a work list, so it waits for fresh data instead of showing the cached list first:
    // that list can still hold a case just closed or given away.
    staleReloadMode: 'blocking',
    handler: async ({ params, context }) => {
      // A paused school shows its notice from the layout; there is nothing to load.
      if (!context.school) return undefined
      return loadToday(params.schoolSlug, context.school.role)
    },
  },
  component: Today,
})

function Today() {
  const today = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!today) return null
  return (
    <TodayPage
      schoolSlug={schoolSlug}
      items={today.items}
      plan={today.plan}
      readiness={today.readiness}
      own={today.own}
      now={today.now}
    />
  )
}
