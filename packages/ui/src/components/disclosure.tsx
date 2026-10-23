import type { ReactNode } from 'react'
import { ChevronRight } from '../icons'
import { Icon } from './icon'

// A small fold under a line ("Hvorfor?", a line's "Historikk"), where the edge to edge `Fold` would
// be too much (spec 0032). A native `details` with the same turning chevron and opening body, so
// Enter or Space opens it with no script. It fills the width it sits in (`w-full`, also inside an `items-start` column),
// and its text takes that width (`w-0 min-w-full`), so opening it in a table cell never widens the
// column and shifts the table. The summary is a 44px target on touch screens.
export function Disclosure({
  summary,
  children,
}: {
  readonly summary: ReactNode
  readonly children: ReactNode
}) {
  return (
    <details className="group fold-details w-full text-sm">
      <summary className="-mx-1 inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-control px-1 font-medium text-text-muted transition-colors duration-(--motion-fast) ease-ui hover:text-text lg:min-h-8 [&::-webkit-details-marker]:hidden">
        <Icon
          icon={ChevronRight}
          className="transition-transform duration-(--motion-base) ease-ui group-open:rotate-90"
        />
        {summary}
      </summary>
      <div className="w-0 min-w-full pt-1">{children}</div>
    </details>
  )
}
