import type { ReactNode } from 'react'
import { ChevronRight } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

// What can wait, folded (spec 0032: Senere, Historikk, a record's sections). A native `details`, so
// it opens with Enter or Space and needs no script. The summary holds a title and a muted meta line;
// the chevron turns and the body opens in `--motion-base`.
export function Fold({
  title,
  meta,
  defaultOpen = false,
  id,
  children,
}: {
  readonly title: ReactNode
  readonly meta?: ReactNode
  readonly defaultOpen?: boolean
  readonly id?: string
  readonly children: ReactNode
}) {
  return (
    <details
      id={id}
      data-edge
      open={defaultOpen}
      className="group fold-details -mx-gutter border-y border-border bg-surface framed:sm:border-x [&+&]:border-t-0"
    >
      <summary
        className={cn(
          'flex min-h-14 cursor-pointer list-none items-center gap-2.5 px-gutter',
          'transition-colors duration-(--motion-fast) ease-ui hover:bg-hover focus-visible:-outline-offset-4',
          '[&::-webkit-details-marker]:hidden',
        )}
      >
        <Icon
          icon={ChevronRight}
          className="text-text-muted transition-transform duration-(--motion-base) ease-ui group-open:rotate-90"
        />
        <span className="font-semibold">{title}</span>
        {meta ? (
          <span className="min-w-0 flex-1 truncate text-sm text-text-muted">
            {meta}
          </span>
        ) : null}
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  )
}
