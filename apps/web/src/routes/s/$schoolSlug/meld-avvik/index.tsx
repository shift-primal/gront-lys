import { createFileRoute, redirect } from '@tanstack/react-router'

// "Meld avvik" moved under Meld (spec 0032, AC-23): the old address only redirects.
export const Route = createFileRoute('/s/$schoolSlug/meld-avvik/')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/s/$schoolSlug/meld/avvik',
      params: { schoolSlug: params.schoolSlug },
    })
  },
})
