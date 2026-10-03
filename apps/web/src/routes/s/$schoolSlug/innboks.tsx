import { createFileRoute, notFound } from '@tanstack/react-router'
import { InboxPage } from '#/features/inbox/inbox-page'
import { myInbox } from '#/features/inbox/server'

export const Route = createFileRoute('/s/$schoolSlug/innboks')({
  loader: async ({ params }) => {
    const inbox = await myInbox({ data: { slug: params.schoolSlug } })
    if (!inbox.ok) throw notFound()
    return inbox.value
  },
  component: Inbox,
})

function Inbox() {
  const { items, now } = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  return <InboxPage schoolSlug={schoolSlug} items={items} now={now} />
}
