import { createFileRoute, redirect } from '@tanstack/react-router'

// Innboks became I dag (spec 0032, AC-23): the old address only redirects.
export const Route = createFileRoute('/s/$schoolSlug/innboks')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/s/$schoolSlug/i-dag',
      params: { schoolSlug: params.schoolSlug },
    })
  },
})
