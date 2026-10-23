import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { ReportPage } from '#/features/cases/report-page'
import { reportOptions } from '#/features/cases/server'
import { pageHead } from '#/features/shell/page-head'

export const Route = createFileRoute('/s/$schoolSlug/meld/avvik')({
  head: () => pageHead(m.report_title()),
  loader: async ({ params, context }) => {
    // A paused school shows its notice from the layout; there is nothing to load.
    if (!context.school) return undefined
    const options = await reportOptions({ data: { slug: params.schoolSlug } })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: Report,
})

function Report() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  if (!options) return null
  const { classes, teachers, today } = options
  return (
    <ReportPage
      schoolSlug={schoolSlug}
      classes={classes}
      teachers={teachers}
      today={today}
    />
  )
}
