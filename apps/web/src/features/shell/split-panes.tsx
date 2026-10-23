import { cn } from '@gront-lys/ui/cn'
import type { ReactNode } from 'react'

// A list and the record open beside it (spec 0032, AC-16): from 1024px the list in 5 parts and the
// record in 6, filling the screen under the header (the main column's own space above and below is
// taken back and given to each pane); below it the record replaces the list. The list keeps the
// look it has on its own page; the record lies under it, its edge shaded by the list's
// (`pane-under`), so opening a row never lifts the list. Each pane is a column padded by the
// gutter, so rows and bands inside it still run edge to edge.
export function SplitPanes({
  list,
  open,
  children,
}: {
  readonly list: ReactNode
  // Whether a record is open, so a phone shows it instead of the list.
  readonly open: boolean
  readonly children: ReactNode
}) {
  return (
    <div className="lg:-mx-gutter lg:-mt-5 lg:-mb-10 lg:grid lg:min-h-(--size-split-h) lg:grid-cols-11">
      <div
        className={cn(
          'min-w-0 lg:col-span-5 lg:border-r lg:border-border lg:px-gutter lg:pt-5 lg:pb-10',
          open && 'hidden lg:block',
        )}
      >
        {list}
      </div>
      <div
        className={cn(
          'min-w-0 lg:col-span-6 lg:pane-under lg:px-gutter lg:pt-5 lg:pb-10',
          !open && 'hidden lg:block',
        )}
      >
        {children}
      </div>
    </div>
  )
}
