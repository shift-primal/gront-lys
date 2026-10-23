import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronLeft } from '@gront-lys/ui/icons'
import { Link } from '@tanstack/react-router'

// "Tilbake til skolene" over a school's page and the new school form, as a record's back link.
export function AdminBackLink() {
  return (
    <Link
      to="/admin"
      className="-ml-1.5 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-1.5 font-medium text-text-muted no-underline"
    >
      <Icon icon={ChevronLeft} />
      {m.admin_back()}
    </Link>
  )
}
