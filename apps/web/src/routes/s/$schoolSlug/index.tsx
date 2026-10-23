import { createFileRoute, redirect } from '@tanstack/react-router'

// The school opens on I dag (spec 0032, AC-23).
export const Route = createFileRoute('/s/$schoolSlug/')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/s/$schoolSlug/i-dag',
      params: { schoolSlug: params.schoolSlug },
    })
  },
})
