import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { PageFrame } from './page-frame'

// Answers 404 and keeps the root route's `noindex` (spec 0027, AC-11).
export function NotFound() {
  return (
    <PageFrame>
      <PageHeader title={m.not_found_title()} lead={m.not_found_lead()} />
      <p>
        <Link to="/">{m.not_found_home()}</Link>
      </p>
    </PageFrame>
  )
}
