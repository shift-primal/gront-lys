import { Dialog } from '@base-ui/react/dialog'
import type { ComponentProps, ReactNode } from 'react'
import { X } from '../icons'
import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'
import { buttonStyles } from './button'
import { Icon } from './icon'

type FinalFocus = ComponentProps<typeof Dialog.Popup>['finalFocus']

// An edge anchored panel on Base UI Dialog: modal, traps focus, closes on Escape and on a click outside,
// and returns focus to the control that opened it unless `finalFocus` says otherwise (spec 0005, AC-5).
export function Drawer({
  open,
  onOpenChange,
  title,
  side = 'left',
  finalFocus,
  children,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly title: string
  readonly side?: 'left' | 'right'
  readonly finalFocus?: FinalFocus
  readonly children: ReactNode
}) {
  const { close } = useUiStrings()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-backdrop transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          finalFocus={finalFocus}
          className={cn(
            'fixed inset-y-0 z-50 flex w-72 max-w-full flex-col gap-4 overflow-y-auto bg-surface p-4 shadow-dialog transition-transform duration-150 focus-visible:outline-none',
            side === 'left'
              ? 'left-0 border-r border-border data-ending-style:-translate-x-full data-starting-style:-translate-x-full'
              : 'right-0 border-l border-border data-ending-style:translate-x-full data-starting-style:translate-x-full',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="text-lg font-semibold">
              {title}
            </Dialog.Title>
            <Dialog.Close
              aria-label={close}
              className={buttonStyles({ variant: 'ghost', iconOnly: true })}
            >
              <Icon icon={X} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
