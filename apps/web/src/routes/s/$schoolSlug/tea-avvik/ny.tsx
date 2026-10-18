import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { pageHead } from '#/features/shell/page-head'
import { TeaReportPage } from '#/features/tea/report-page'
import { teaReportOptions } from '#/features/tea/server'

// `laerer` is the teacher a teacher card opened "Meld TEA-avvik" for (spec 0021, AC-2); anything
// but an id is left out, so the form opens with no teacher.
const search = z.object({ laerer: z.uuid().optional().catch(undefined) })

// "Meld TEA-avvik" (spec 0021, AC-2, AC-3), for every role.
export const Route = createFileRoute('/s/$schoolSlug/tea-avvik/ny')({
  head: () => pageHead(m.tea_report_title()),
  validateSearch: search,
  loaderDeps: ({ search }) => ({ laerer: search.laerer }),
  loader: async ({ params, context, deps }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const options = await teaReportOptions({
      data: { slug: params.schoolSlug, teacherMemberId: deps.laerer },
    })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: NewTeaDeviation,
})

function NewTeaDeviation() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!options) return null
  return (
    <TeaReportPage
      // A new prefill is a new form, with its own id.
      key={options.teacherMemberId ?? 'none'}
      schoolSlug={schoolSlug}
      options={options}
    />
  )
}
