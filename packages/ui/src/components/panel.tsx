import type { ComponentProps, ReactNode } from 'react'
import { useId } from 'react'
import { cn } from '../lib/cn'

// A square group with hairlines and an optional label heading (spec 0032; replaces Card). It runs edge
// to edge from the page gutter, like the rows. A caller may arrange its content (layout, `gap-*`,
// `max-w-*`); every other look is a variant here.
export function Panel({
  label,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'aria-labelledby'> & {
  readonly label?: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={label ? id : undefined} {...props}>
      {label ? <SectionLabel id={id}>{label}</SectionLabel> : null}
      <div
        data-edge
        className={cn(
          '-mx-gutter min-w-0 border-y border-border bg-surface px-gutter py-4 text-text framed:sm:border-x',
          className,
        )}
      >
        {children}
      </div>
    </section>
  )
}

// The 13px capital label over a group, with an optional count or note at its right. In flow it
// keeps 28px above and 10px below; `stacked` is for a label whose section sits in a 24px gap
// column and spaces its own children by gap, where those margins would add to the gaps.
export function SectionLabel({
  id,
  aside,
  stacked = false,
  children,
}: {
  readonly id?: string
  readonly aside?: ReactNode
  readonly stacked?: boolean
  readonly children: ReactNode
}) {
  return (
    <h2
      id={id}
      className={cn(
        'flex items-baseline justify-between gap-2 text-label font-bold uppercase tracking-label text-text-muted',
        stacked ? 'mt-1' : 'mt-7 mb-2.5',
      )}
    >
      <span>{children}</span>
      {aside ? (
        <span className="text-sm font-medium normal-case tracking-normal">
          {aside}
        </span>
      ) : null}
    </h2>
  )
}
