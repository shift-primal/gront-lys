import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { type BadgeTone, toneIcons } from './badge'
import { Icon } from './icon'

const toneText = {
  ok: 'text-ok',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  neutral: 'text-text',
} as const satisfies Record<BadgeTone, string>

// A count that opens the list behind it: the tone icon and label, the number, and a sub line. A button card, so the
// whole tile is one target with one name.
export function StatTile({
  tone,
  label,
  value,
  sub,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'children' | 'type'> & {
  readonly tone: BadgeTone
  readonly label: string
  readonly value: number
  readonly sub: string
}) {
  return (
    <button
      type="button"
      className={cn(
        'flex min-w-0 cursor-pointer flex-col items-start gap-1 rounded-card border border-border bg-surface px-5 py-4 text-left text-text transition-colors duration-150 ease-ui hover:border-border-control',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'inline-flex items-center gap-2 text-sm font-semibold',
          toneText[tone],
        )}
      >
        <Icon icon={toneIcons[tone]} size="sm" />
        {label}
      </span>
      <span className="text-stat leading-tight font-bold tabular-nums">
        {value}
      </span>
      <span className="text-sm text-text-muted">{sub}</span>
    </button>
  )
}
