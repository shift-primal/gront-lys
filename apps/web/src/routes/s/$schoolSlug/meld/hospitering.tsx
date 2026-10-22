import { hospitering } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { z } from 'zod'
import { NewHospiteringPage } from '#/features/hospitering/new-hospitering-page'
import { hospiteringOptions } from '#/features/hospitering/server'
import { pageHead } from '#/features/shell/page-head'

// `laerer` names the teacher "Planlegg hospitering" on a teacher card was opened for (spec 0026,
// AC-2); anything but an id is left out, so the form opens empty.
const search = z.object({ laerer: z.uuid().optional().catch(undefined) })

// "Ny hospitering" (spec 0026, AC-2), only for the roles that may create one; the server checks
// again on save.
export const Route = createFileRoute('/s/$schoolSlug/meld/hospitering')({
  head: () => pageHead(m.hospitering_new_title()),
  validateSearch: search,
  loader: async ({ params, context }) => {
    if (!context.school) return undefined
    if (!hospitering.creators.includes(context.school.role)) throw notFound()
    const options = await hospiteringOptions({
      data: { slug: params.schoolSlug },
    })
    if (!options.ok) throw notFound()
    return options.value
  },
  component: NewHospitering,
})

function NewHospitering() {
  const options = Route.useLoaderData()
  const { schoolSlug } = Route.useParams()
  const { laerer } = Route.useSearch()
  if (!options) return null
  return (
    <NewHospiteringPage
      // A new teacher is a new form, with its own id and prefill.
      key={laerer ?? 'none'}
      schoolSlug={schoolSlug}
      options={options}
      observedMemberId={laerer}
    />
  )
}
