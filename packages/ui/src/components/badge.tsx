import type { ReactNode } from 'react'
import { Check, Circle, CircleAlert, Info, TriangleAlert } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

export type BadgeTone = 'ok' | 'warning' | 'danger' | 'info' | 'neutral'

const tones = {
  ok: { icon: Check, className: 'border-ok-bd bg-ok-bg text-ok' },
  warning: {
    icon: TriangleAlert,
    className: 'border-warning-bd bg-warning-bg text-warning',
  },
  danger: {
    icon: CircleAlert,
    className: 'border-danger-bd bg-danger-bg text-danger',
  },
  info: { icon: Info, className: 'border-info-bd bg-info-bg text-info' },
  neutral: {
    icon: Circle,
    className: 'border-border-control bg-surface text-text',
  },
} as const

// The icon for each tone, for anything else that shows a status (a stat tile, a group heading, an icon tile).
export const toneIcons = {
  ok: Check,
  warning: TriangleAlert,
  danger: CircleAlert,
  info: Info,
  neutral: Circle,
} as const satisfies Record<BadgeTone, unknown>

// A short status label (spec 0005, AC-9). It always shows an icon and words, never colour alone.
// The tone is chosen by the caller from a domain status; Badge knows nothing about statuses.
export function Badge({
  tone,
  children,
  className,
}: {
  readonly tone: BadgeTone
  readonly children: ReactNode
  readonly className?: string
}) {
  const { icon, className: toneClass } = tones[tone]
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-control border px-2 py-0.5 text-sm font-medium',
        toneClass,
        className,
      )}
    >
      <Icon icon={icon} size="sm" />
      <span className="min-w-0">{children}</span>
    </span>
  )
}
