import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { myInbox } from '#/features/inbox/server'
import { TodayPage } from '#/features/inbox/today-page'
import { planSummary } from '#/features/planning/server'
import { readinessSummary } from '#/features/readiness/server'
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
      const data = { slug: params.schoolSlug }
      // The faglig leder's readiness counts feed the band (spec 0022, AC-10; spec 0032, AC-9);
      // nobody else asks for them. The annual plan's row (spec 0025, AC-15) for everyone but
      // office. Each is optional: a failure leaves it out instead of failing I dag, so an error
      // never turns the band red.
      const [inbox, readiness, plan] = await Promise.all([
        myInbox({ data }),
        context.school.role === 'faglig_leder'
          ? readinessSummary({ data }).catch(() => undefined)
          : undefined,
        context.school.role !== 'office'
          ? planSummary({ data }).catch(() => undefined)
          : undefined,
      ])
      if (!inbox.ok) throw notFound()
      return {
        ...inbox.value,
        readiness: readiness?.ok ? readiness.value : undefined,
        plan: plan?.ok ? plan.value : undefined,
      }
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
      now={today.now}
    />
  )
}
