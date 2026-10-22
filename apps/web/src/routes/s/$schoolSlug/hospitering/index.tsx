import { createFileRoute, redirect } from '@tanstack/react-router'
import { oldListSearch } from '#/features/cases/old-addresses'

// The hospitering list became a kind in Saker (spec 0032, AC-23): the old address only redirects, its filters mapped.
export const Route = createFileRoute('/s/$schoolSlug/hospitering/')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/s/$schoolSlug/saker',
      params: { schoolSlug: params.schoolSlug },
      search: oldListSearch('hos', search),
    })
  },
})
