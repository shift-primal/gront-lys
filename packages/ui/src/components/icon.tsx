import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'

// Decorative by default: hidden from screen readers. Pass `label` only when the icon stands alone.
export function Icon({
  icon: Glyph,
  size = 'md',
  label,
  className,
}: {
  readonly icon: LucideIcon
  readonly size?: 'sm' | 'md' | 'lg'
  readonly label?: string
  readonly className?: string
}) {
  return (
    <Glyph
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
      className={cn(
        'shrink-0',
        size === 'sm' && 'size-4',
        size === 'md' && 'size-5',
        size === 'lg' && 'size-6',
        className,
      )}
    />
  )
}
