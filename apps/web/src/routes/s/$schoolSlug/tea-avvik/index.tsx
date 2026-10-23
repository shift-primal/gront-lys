import { createFileRoute, redirect } from '@tanstack/react-router'
import { oldListSearch } from '#/features/cases/old-addresses'

// The TEA list became a kind in Saker (spec 0032, AC-23): the old address only redirects, its filters mapped.
export const Route = createFileRoute('/s/$schoolSlug/tea-avvik/')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/s/$schoolSlug/saker',
      params: { schoolSlug: params.schoolSlug },
      search: oldListSearch('tea', search),
    })
  },
})
