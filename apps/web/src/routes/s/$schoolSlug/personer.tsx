import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { PeoplePage } from '#/features/people/people-page'
import { listPeople } from '#/features/people/server'
import { pageHead } from '#/features/shell/page-head'

const search = z.object({
  side: z.coerce.number().int().min(1).optional().catch(undefined),
  // The router reads `?visDeaktiverte=true` as a boolean; anything else ("nei") is off, which
  // z.coerce.boolean would read as on (issue 164).
  visDeaktiverte: z.boolean().optional().catch(undefined),
})

// The faglig leder's people page (spec 0010). Anyone else gets the not found page (AC-2).
export const Route = createFileRoute('/s/$schoolSlug/personer')({
  head: () => pageHead(m.people_title()),
  validateSearch: search,
  loaderDeps: ({ search: { side, visDeaktiverte } }) => ({
    page: side ?? 1,
    showDeactivated: visDeaktiverte ?? false,
  }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await listPeople({
      data: { slug: params.schoolSlug, ...deps },
    })
    if (!answer.ok) throw notFound()
    return { ...answer.value, showDeactivated: deps.showDeactivated }
  },
  component: People,
})

function People() {
  const data = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!data) return null
  return (
    <PeoplePage
      schoolSlug={schoolSlug}
      people={data.people}
      page={data.page}
      pageCount={data.pageCount}
      showDeactivated={data.showDeactivated}
      readOnly={data.readOnly}
      emailEnabled={data.emailEnabled}
    />
  )
}
