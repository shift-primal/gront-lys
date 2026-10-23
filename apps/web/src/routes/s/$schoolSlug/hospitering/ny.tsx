import { createFileRoute, redirect } from '@tanstack/react-router'
import { keptParams } from '#/features/cases/old-addresses'

// "Ny hospitering" moved under Meld (spec 0032, AC-23): the old address only redirects, its prefill kept.
export const Route = createFileRoute('/s/$schoolSlug/hospitering/ny')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/s/$schoolSlug/meld/hospitering',
      params: { schoolSlug: params.schoolSlug },
      search: keptParams(search, ['laerer']),
    })
  },
})
