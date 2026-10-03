import { createFileRoute, notFound } from '@tanstack/react-router'
import { ReportPage } from '#/features/cases/report-page'
import { reportOptions } from '#/features/cases/server'

export const Route = createFileRoute('/s/$schoolSlug/meld-avvik')({
  loader: async ({ params }) => {
    const options = await reportOptions({ data: { slug: params.schoolSlug } })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: Report,
})

function Report() {
  const { classes } = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  return <ReportPage schoolSlug={schoolSlug} classes={classes} />
}
