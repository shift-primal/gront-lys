import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { ReadinessBoard } from '#/features/readiness/board'
import { getReadiness } from '#/features/readiness/server'
import { pageHead } from '#/features/shell/page-head'
import { TeachersTabs } from '#/features/teachers/teachers-tabs'

// The faglig leder's readiness board (spec 0022), the "Klasser" tab on Lærere. Anyone else gets
// the not found page (AC-1). Static, so it wins over `$memberId`.
export const Route = createFileRoute('/s/$schoolSlug/laerere/klasser')({
  head: () => pageHead(`${m.teachers_tab_classes()} – ${m.teachers_title()}`),
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await getReadiness({ data: { slug: params.schoolSlug } })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: Classes,
})

function Classes() {
  const view = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!view) return null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.teachers_title()} lead={m.readiness_lead()} />
      <TeachersTabs schoolSlug={schoolSlug} red={view.counts.red} />
      <ReadinessBoard schoolSlug={schoolSlug} view={view} />
    </div>
  )
}
