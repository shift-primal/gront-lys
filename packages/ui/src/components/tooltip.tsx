import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import type { ReactElement } from 'react'

// A short label shown on hover and on keyboard focus, for controls that show only an icon.
// The control keeps its own accessible name; the tooltip only repeats it for sighted users.
export function Tooltip({
  label,
  side = 'right',
  children,
}: {
  readonly label: string
  readonly side?: 'top' | 'bottom' | 'left' | 'right'
  readonly children: ReactElement
}) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={8} className="z-50">
          <BaseTooltip.Popup
            aria-hidden
            className="rounded-control border border-border bg-surface px-2 py-1 text-sm text-text shadow-popover"
          >
            {label}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}

export const TooltipProvider = BaseTooltip.Provider
