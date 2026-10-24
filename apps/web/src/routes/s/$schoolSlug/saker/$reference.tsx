import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { CasePage } from '#/features/cases/case-page'
import { caseByReference } from '#/features/cases/server'
import { RecordNotFound } from '#/features/cases/split-view'
import { printNoticeSchema } from '#/features/print/notice'
import { pageHead } from '#/features/shell/page-head'
import { UnsavedScope } from '#/features/shell/unsaved-scope'

// The one address of a case (spec 0032, AC-16). A reference that is malformed, unknown, too large
// or hidden is the same not found (spec 0007, AC-9), shown in the record's pane with the list
// beside it. "TEA 3" reads as "TEA-3" (AC-12). `utskrift` is a refused printout's notice (spec
// 0036, AC-2).
export const Route = createFileRoute('/s/$schoolSlug/saker/$reference')({
  validateSearch: (raw: Record<string, unknown>) => {
    const utskrift = printNoticeSchema.safeParse(raw.utskrift)
    return utskrift.success ? { utskrift: utskrift.data } : {}
  },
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
      : pageHead(m.case_not_found_title()),
  notFoundComponent: RecordNotFound,
  component: Case,
})

function Case() {
  const page = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  const { utskrift } = Route.useSearch()
  if (!page) return null
  // Keyed by the case: another row is another record, with its own sections and edit state.
  return (
    <UnsavedScope key={page.caseId}>
      <CasePage page={page} schoolSlug={schoolSlug} printNotice={utskrift} />
    </UnsavedScope>
  )
}
