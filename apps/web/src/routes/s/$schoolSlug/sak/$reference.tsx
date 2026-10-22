import { createFileRoute, redirect } from '@tanstack/react-router'

// A case has one address now, under Saker (spec 0032, AC-16, AC-23): the old one only redirects,
// the reference passed through untouched.
export const Route = createFileRoute('/s/$schoolSlug/sak/$reference')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/s/$schoolSlug/saker/$reference',
      params: { schoolSlug: params.schoolSlug, reference: params.reference },
    })
  },
})
