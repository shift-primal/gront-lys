import { m } from '@gront-lys/i18n/messages'
import { createFileRoute } from '@tanstack/react-router'
import { MeldPage } from '#/features/meld/meld-page'
import { pageHead } from '#/features/shell/page-head'

// "Hva har skjedd?" (spec 0032, AC-19): the one Meld entry, the kinds this member may create.
export const Route = createFileRoute('/s/$schoolSlug/meld/')({
  head: () => pageHead(m.meld_title()),
  component: Meld,
})

function Meld() {
  const { school } = Route.useRouteContext()
  const { schoolSlug } = Route.useParams()
  if (!school) return null
  return <MeldPage schoolSlug={schoolSlug} role={school.role} />
}
