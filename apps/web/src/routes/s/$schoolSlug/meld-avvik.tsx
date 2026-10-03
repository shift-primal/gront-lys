import { createFileRoute } from '@tanstack/react-router'
import { ReportPage } from '#/features/cases/report-page'

export const Route = createFileRoute('/s/$schoolSlug/meld-avvik')({
  component: Report,
})

function Report() {
  const { schoolSlug } = Route.useParams()
  return <ReportPage schoolSlug={schoolSlug} />
}
