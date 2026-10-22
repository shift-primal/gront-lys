import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../lib/cn'

// A data table (spec 0032: square, hairlines, no fill on a row). From 768px it is a normal table. Below
// that each row becomes a stacked block, edge to edge from the gutter like a list row, with a label per
// value instead of scrolling sideways (spec 0005, AC-9). The labels are real elements inside each cell,
// hidden from view (and from screen readers) from 768px where the column header says the same, never
// CSS generated text.
export function Table({
  caption,
  className,
  children,
  ...props
}: Omit<ComponentProps<'table'>, 'children'> & {
  readonly caption: string
  readonly children: ReactNode
}) {
  return (
    <table
      className={cn(
        'block w-full text-left md:table md:border-collapse',
        className,
      )}
      {...props}
    >
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  )
}

export function TableHead({ className, ...props }: ComponentProps<'thead'>) {
  return (
    <thead
      className={cn('hidden md:table-header-group', className)}
      {...props}
    />
  )
}

export function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return (
    <tbody
      className={cn(
        '-mx-gutter block divide-y divide-border border-y border-border bg-surface md:mx-0 md:table-row-group md:divide-y-0 md:border-0 md:bg-transparent',
        className,
      )}
      {...props}
    />
  )
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      className={cn(
        'block px-gutter py-3 md:table-row md:border-b md:border-border md:p-0',
        className,
      )}
      {...props}
    />
  )
}

export function TableHeaderCell({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-border-control px-3 py-2.5 align-bottom text-label font-bold uppercase tracking-label text-text-muted first:pl-0 last:pr-0',
        className,
      )}
      {...props}
    />
  )
}

// `label` is the column name shown beside the value on a phone. `header` makes the cell the row's header.
// `wideOnly` leaves the cell out of the phone card, for a column the card can do without.
export function TableCell({
  label,
  header = false,
  wideOnly = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<'td'>, 'scope'> & {
  readonly label: string
  readonly header?: boolean
  readonly wideOnly?: boolean
}) {
  const Cell = header ? 'th' : 'td'
  return (
    <Cell
      scope={header ? 'row' : undefined}
      className={cn(
        'flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1 text-left font-normal md:table-cell md:px-3 md:py-3 md:align-top md:first:pl-0 md:last:pr-0',
        header && 'font-semibold',
        wideOnly && 'hidden',
        className,
      )}
      {...props}
    >
      <span className="text-sm font-medium text-text-muted md:hidden">
        {label}
      </span>
      <span className="min-w-0">{children}</span>
    </Cell>
  )
}
