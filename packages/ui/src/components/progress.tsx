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

const fills = {
  warning: 'bg-warning-bd',
  danger: 'bg-danger-bd',
  ok: 'bg-ok-bd',
} as const

// Equal steps, some used (the four days to report a TEA deviation). The words next to it say the same thing, so the
// steps are hidden from screen readers.
export function Segments({
  total,
  filled,
  tone = 'warning',
}: {
  readonly total: number
  readonly filled: number
  readonly tone?: keyof typeof fills
}) {
  return (
    <div aria-hidden className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the steps are positions, they never move
          key={i}
          className={cn(
            'h-2 flex-1 rounded-full',
            i < filled ? fills[tone] : 'bg-border',
          )}
        />
      ))}
    </div>
  )
}
