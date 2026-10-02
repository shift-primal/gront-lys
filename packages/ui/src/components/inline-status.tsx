import type { ReactNode } from 'react'
import { Check, CircleAlert, Info, TriangleAlert } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

export type StatusTone = 'ok' | 'info' | 'warning' | 'danger'

const tones = {
  ok: { icon: Check, className: 'bg-ok-bg text-ok' },
  info: { icon: Info, className: 'bg-info-bg text-info' },
  warning: { icon: TriangleAlert, className: 'bg-warning-bg text-warning' },
  danger: { icon: CircleAlert, className: 'bg-danger-bg text-danger' },
} as const

// The result of an action, shown next to what changed (spec 0005, AC-7). Success, info and warning are
// announced politely (`role="status"`), an error at once (`role="alert"`). The live region is always in the
// page and the message is put into it, so screen readers announce the change. An icon and words carry the
// meaning, never colour alone.
export function InlineStatus({
  tone,
  children,
  className,
}: {
  readonly tone: StatusTone
  readonly children?: ReactNode
  readonly className?: string
}) {
  const { icon, className: toneClass } = tones[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('min-w-0', className)}
    >
      {children ? (
        <p
          className={cn(
            'flex items-start gap-2 rounded-control px-3 py-2 text-sm font-medium',
            toneClass,
          )}
        >
          <Icon icon={icon} size="sm" className="mt-0.5" />
          <span className="min-w-0">{children}</span>
        </p>
      ) : null}
    </div>
  )
}
