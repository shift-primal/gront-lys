import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { CasePage } from '#/features/cases/case-page'
import { caseByReference } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

// A reference that is malformed, unknown, too large or hidden is the same not found (AC-9).
export const Route = createFileRoute('/s/$schoolSlug/sak/$reference')({
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const found = await caseByReference({
      data: { slug: params.schoolSlug, reference: params.reference },
    })
    if (!found.ok) throw notFound()
    return found.value
  },
  head: ({ loaderData }) =>
    loaderData
      ? pageHead(m.case_document_title({ reference: loaderData.reference }))
      : { meta: [] },
  component: Case,
})

function Case() {
  const page = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!page) return null
  return <CasePage page={page} schoolSlug={schoolSlug} />
}
