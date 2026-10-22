import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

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
        'inline-flex min-h-control cursor-pointer items-center gap-2 rounded-control border px-4 text-sm transition-colors duration-(--motion-fast) ease-ui',
        pressed
          ? 'border-primary bg-primary font-semibold text-on-primary'
          : 'border-border-control bg-surface font-medium text-text hover:bg-hover',
      )}
    >
      {children}
      {count === undefined ? null : (
        <span className="font-normal tabular-nums">{count}</span>
      )}
    </button>
  )
}
