import { createFileRoute, notFound } from '@tanstack/react-router'
import { InboxPage } from '#/features/inbox/inbox-page'
import { myInbox } from '#/features/inbox/server'

export const Route = createFileRoute('/s/$schoolSlug/innboks')({
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const inbox = await myInbox({ data: { slug: params.schoolSlug } })
    if (!inbox.ok) throw notFound()
    return inbox.value
  },
  component: Inbox,
})

function Inbox() {
  const inbox = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!inbox) return null
  return (
    <InboxPage schoolSlug={schoolSlug} items={inbox.items} now={inbox.now} />
  )
}
