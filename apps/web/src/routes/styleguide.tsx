import { createFileRoute, notFound } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// Development only (spec 0005, AC-13): the page is imported behind the same flag as the check,
// so Vite drops it from a production build.
const Styleguide = import.meta.env.DEV
  ? lazy(() =>
      import('#/features/styleguide/styleguide').then((mod) => ({
        default: mod.Styleguide,
      })),
    )
  : undefined

export const Route = createFileRoute('/styleguide')({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  component: () =>
    Styleguide ? (
      <Suspense>
        <Styleguide />
      </Suspense>
    ) : null,
})
