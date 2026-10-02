import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

// An empty list always leads somewhere (spec 0005, AC-9): a heading, one sentence and one action are all
// required, so the type refuses an empty state with nothing to do next.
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
        'flex flex-col items-start gap-3 rounded-card border border-dashed border-border-control bg-surface p-6 text-text',
        className,
      )}
    >
      <Heading className="text-xl">{heading}</Heading>
      <p className="max-w-text text-text-muted">{text}</p>
      <div>{action}</div>
    </div>
  )
}
