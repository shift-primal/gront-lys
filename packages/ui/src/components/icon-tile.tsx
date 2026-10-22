import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'
import type { BadgeTone } from './badge'
import { Icon } from './icon'

const tones = {
  plain: 'border-border bg-bg text-text',
  ok: 'border-ok-bd bg-ok-bg text-ok',
  warning: 'border-warning-bd bg-warning-bg text-warning',
  danger: 'border-danger-bd bg-danger-bg text-danger',
  info: 'border-info-bd bg-info-bg text-info',
  neutral: 'border-border-control bg-surface text-text',
} as const satisfies Record<BadgeTone | 'plain', string>

// A square behind an icon: 36px for the kind of a case in a list, 56px for the overall status. Decorative; the
// words next to it carry the meaning.
export function IconTile({
  icon,
  tone = 'plain',
  size = 'md',
}: {
  readonly icon: LucideIcon
  readonly tone?: BadgeTone | 'plain'
  readonly size?: 'md' | 'lg'
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center border',
        size === 'md' ? 'size-9 rounded-control' : 'size-14 rounded-control',
        tones[tone],
      )}
    >
      <Icon icon={icon} size={size === 'md' ? 'md' : 'lg'} />
    </span>
  )
}
