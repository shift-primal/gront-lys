import { createFileRoute, redirect } from '@tanstack/react-router'
import { keptParams } from '#/features/cases/old-addresses'

// "Nytt møte" moved under Meld (spec 0032, AC-23): the old address only redirects, its prefill kept.
export const Route = createFileRoute('/s/$schoolSlug/moter/ny')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/s/$schoolSlug/meld/mote',
      params: { schoolSlug: params.schoolSlug },
      search: keptParams(search, ['fra']),
    })
  },
})
