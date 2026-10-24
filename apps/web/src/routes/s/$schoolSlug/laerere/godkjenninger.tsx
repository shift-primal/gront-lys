import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { printNoticeSchema } from '#/features/print/notice'
import { PrintForm } from '#/features/print/print-form'
import { pageHead } from '#/features/shell/page-head'
import { getApprovalsMatrix } from '#/features/teachers/matrix'
import { ApprovalsMatrix } from '#/features/teachers/matrix-page'
import { TeachersTabs } from '#/features/teachers/teachers-tabs'

// The faglig leder's approvals matrix (spec 0030), the "Godkjenninger" tab on Lærere. Anyone else
// gets the not found page (AC-1). Static, so it wins over `$memberId`. "Last ned PDF" prints it
// (spec 0036, AC-14), and `utskrift` is a refused printout's notice (AC-2).
export const Route = createFileRoute('/s/$schoolSlug/laerere/godkjenninger')({
  validateSearch: (raw: Record<string, unknown>) => {
    const utskrift = printNoticeSchema.safeParse(raw.utskrift)
    return utskrift.success ? { utskrift: utskrift.data } : {}
  },
  head: () => pageHead(`${m.teachers_tab_approvals()} – ${m.teachers_title()}`),
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const answer = await getApprovalsMatrix({
      data: { slug: params.schoolSlug },
    })
    if (!answer.ok) throw notFound()
    return answer.value
  },
  component: Approvals,
})

function Approvals() {
  const view = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  const { utskrift } = Route.useSearch()
  if (!view) return null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.teachers_title()} lead={m.matrix_lead()} />
      <TeachersTabs schoolSlug={schoolSlug} red={view.red} />
      <PrintForm
        action={`/s/${schoolSlug}/utskrift/godkjenninger`}
        fields={{}}
        notice={utskrift}
      />
      <ApprovalsMatrix schoolSlug={schoolSlug} view={view} />
    </div>
  )
}
