import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { AuditLogView } from '#/features/audit/audit-page'
import { listAuditLog } from '#/features/audit/server'
import { pageHead } from '#/features/shell/page-head'

// The page's cursor lives in the URL, so a reload or the back button keeps the page (AC-1).
const search = z.object({
  side: z.string().max(200).optional().catch(undefined),
})

// The school log (spec 0016). Anyone but the active faglig leder gets the not found page (AC-1).
export const Route = createFileRoute('/s/$schoolSlug/logg')({
  head: () => pageHead(m.audit_title()),
  validateSearch: search,
  loaderDeps: ({ search: { side } }) => ({ cursor: side }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await listAuditLog({
      data: { slug: params.schoolSlug, cursor: deps.cursor },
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
  return <AuditLogView schoolSlug={schoolSlug} page={page} />
}
