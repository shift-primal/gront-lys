import { createFileRoute, redirect } from '@tanstack/react-router'

// The school opens on Innboks until Oversikt arrives with #29 (spec 0007, AC-8).
export const Route = createFileRoute('/s/$schoolSlug/')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/s/$schoolSlug/innboks',
      params: { schoolSlug: params.schoolSlug },
    })
  },
})
