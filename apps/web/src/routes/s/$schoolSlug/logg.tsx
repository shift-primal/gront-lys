import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { AuditLogView } from '#/features/audit/audit-page'
import { auditFilterOf, auditSearch } from '#/features/audit/search'
import { listAuditLog } from '#/features/audit/server'
import { pageHead } from '#/features/shell/page-head'

// The school log (spec 0016). Anyone but the active faglig leder gets the not found page (AC-7).
// The filters and the page's cursor live in the URL, so a filtered view can be bookmarked and a
// reload or the back button keeps it (AC-1, AC-4).
export const Route = createFileRoute('/s/$schoolSlug/logg')({
  head: () => pageHead(m.audit_title()),
  validateSearch: auditSearch,
  loaderDeps: ({ search }) => auditFilterOf(search),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await listAuditLog({
      data: { slug: params.schoolSlug, ...deps },
    })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: AuditLog,
})

function AuditLog() {
  const page = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!page) return null
  // Not keyed by the filters, so a filter keeps focus while the log reloads under it.
  return <AuditLogView schoolSlug={schoolSlug} page={page} />
}
