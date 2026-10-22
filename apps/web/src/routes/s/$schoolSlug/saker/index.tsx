import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { SakerPage } from '#/features/cases/saker-page'
import { listSaker } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/s/$schoolSlug/saker/')({
  head: () => pageHead(m.nav_cases()),
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const list = await listSaker({ data: { slug: params.schoolSlug } })
    if (!list.ok) throw notFound()
    return list.value
  },
  component: Saker,
})

function Saker() {
  const list = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!list) return null
  return (
    <SakerPage
      schoolSlug={schoolSlug}
      rows={list.rows}
      more={list.more}
      now={list.now}
    />
  )
}
