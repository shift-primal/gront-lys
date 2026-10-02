import type { ReactNode } from 'react'
import { Check } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

// A pill that filters a list (Alle, Forfalt, …). It is a toggle button with `aria-pressed`. Pressed shows a check
// icon, a border and weight 600 as well as the tint, so the state never rests on colour alone.
export function ToggleChip({
  pressed,
  onPressedChange,
  count,
  children,
}: {
  readonly pressed: boolean
  readonly onPressedChange: (pressed: boolean) => void
  readonly count?: number
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        'inline-flex min-h-control cursor-pointer items-center gap-2 rounded-full border px-4 text-base transition-colors duration-150 ease-ui',
        pressed
          ? 'border-primary bg-nav-current-bg font-semibold text-text'
          : 'border-border-control bg-surface font-medium text-text hover:bg-nav-current-bg',
      )}
    >
      {pressed ? <Icon icon={Check} size="sm" /> : null}
      {children}
      {count === undefined ? null : (
        <span className="font-normal text-text-muted tabular-nums">
          {count}
        </span>
      )}
    </button>
  )
}
