import type { CSSProperties } from 'react'
import { cn } from '../lib/cn'

// A bar for how much of something is done (the årsplan, a quarter). It is a progressbar with its numbers, and the
// caller names it, for example "15 av 21 gjennomført".
export function ProgressBar({
  value,
  max,
  label,
  size = 'sm',
}: {
  readonly value: number
  readonly max: number
  readonly label: string
  readonly size?: 'sm' | 'md'
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn(
        'w-full overflow-hidden rounded-full bg-border',
        size === 'sm' ? 'h-2' : 'h-2.5',
      )}
    >
      <div
        className="h-full w-(--share) rounded-full bg-primary"
        style={{ '--share': `${share * 100}%` } as CSSProperties}
      />
    </div>
  )
}
