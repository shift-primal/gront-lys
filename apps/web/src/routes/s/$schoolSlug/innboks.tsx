import { followUp, hospitering, meeting } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { InboxPage } from '#/features/inbox/inbox-page'
import { myInbox } from '#/features/inbox/server'
import { planSummary } from '#/features/planning/server'
import { readinessSummary } from '#/features/readiness/server'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/s/$schoolSlug/innboks')({
  head: () => pageHead(m.inbox_title()),
  loader: {
    // The inbox is a work list, so it waits for fresh data instead of showing the cached list
    // first: that list can still hold a case just closed or given away.
    staleReloadMode: 'blocking',
    handler: async ({ params, context }) => {
      // A paused school shows its notice from the layout; there is nothing to load.
      if (!context.school) return undefined
      const data = { slug: params.schoolSlug }
      // The faglig leder's readiness line (spec 0022, AC-10); nobody else asks for it. Only a
      // summary, so a failed count shows no line instead of failing the inbox.
      // The annual plan's line (spec 0025, AC-15) for everyone but office, the same way.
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
        // "Nytt tiltak" beside "Meld avvik" for those who may create one (spec 0019, AC-2).
        createsFollowUps: followUp.creators.includes(context.school.role),
        // "Nytt møte" for those who may plan one (spec 0020, AC-3).
        createsMeetings: meeting.creators.includes(context.school.role),
        // "Ny hospitering" for those who may plan one (spec 0026, AC-2).
        createsHospitering: hospitering.creators.includes(context.school.role),
      }
    },
  },
  component: Inbox,
})

function Inbox() {
  const inbox = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!inbox) return null
  return (
    <InboxPage
      schoolSlug={schoolSlug}
      items={inbox.items}
      now={inbox.now}
      readiness={inbox.readiness}
      plan={inbox.plan}
      createsFollowUps={inbox.createsFollowUps}
      createsMeetings={inbox.createsMeetings}
      createsHospitering={inbox.createsHospitering}
    />
  )
}
