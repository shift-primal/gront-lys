import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

// An empty list always leads somewhere (spec 0005, AC-9): a heading, one sentence and one action are all
// required, so the type refuses an empty state with nothing to do next. It sits where the rows would
// (spec 0032): a quiet block edge to edge from the gutter, hairlines above and below.
export function EmptyState({
  heading,
  text,
  action,
  headingLevel = 2,
  className,
}: {
  readonly heading: string
  readonly text: string
  readonly action: ReactNode
  readonly headingLevel?: 2 | 3
  readonly className?: string
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <div
      className={cn(
        '-mx-gutter flex flex-col items-start gap-2 border-y border-border bg-surface px-gutter py-6 text-text framed:sm:border-x',
        className,
      )}
    >
      <Heading className="text-lg font-semibold">{heading}</Heading>
      <p className="max-w-text text-text-muted">{text}</p>
      <div className="mt-2">{action}</div>
    </div>
  )
}
