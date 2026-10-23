import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { PageFrame } from './page-frame'

function NotFoundContent({ home }: { readonly home: ReactNode }) {
  return (
    <>
      <PageHeader title={m.not_found_title()} lead={m.not_found_lead()} />
      <p>{home}</p>
    </>
  )
}

// Answers 404 and keeps the root route's `noindex` (spec 0027, AC-11).
export function NotFound() {
  return (
    <PageFrame>
      <NotFoundContent home={<Link to="/">{m.not_found_home()}</Link>} />
    </PageFrame>
  )
}

// A page inside an open school that does not exist or is not for this role: the same words,
// inside the school's own shell, so the person keeps their nav and stays signed in to the eye.
export function SchoolNotFound({
  schoolSlug,
}: {
  readonly schoolSlug: string
}) {
  // The school's column has no gap of its own, unlike PageFrame's.
  return (
    <div className="flex flex-col gap-6">
      <NotFoundContent
        home={
          <Link to="/s/$schoolSlug/i-dag" params={{ schoolSlug }}>
            {m.nav_go_today()}
          </Link>
        }
      />
    </div>
  )
}
