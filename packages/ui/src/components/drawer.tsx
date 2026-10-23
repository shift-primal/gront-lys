import { Dialog } from '@base-ui/react/dialog'
import type { ComponentProps, ReactNode } from 'react'
import { X } from '../icons'
import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'
import { buttonStyles } from './button'
import { Icon } from './icon'

type FinalFocus = ComponentProps<typeof Dialog.Popup>['finalFocus']

const sides = {
  left: 'inset-y-0 left-0 w-72 border-r border-border data-ending-style:-translate-x-full data-starting-style:-translate-x-full',
  right:
    'inset-y-0 right-0 w-72 border-l border-border data-ending-style:translate-x-full data-starting-style:translate-x-full',
  // A bottom sheet on a phone: rounded at the top, never taller than most of the screen. From
  // 1024px a centred dialog that fades like Dialog (spec 0032).
  bottom:
    'inset-x-0 bottom-0 max-h-sheet rounded-t-overlay border-t border-border data-ending-style:translate-y-full data-starting-style:translate-y-full lg:inset-auto lg:top-1/2 lg:left-1/2 lg:w-full lg:max-w-text lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-overlay lg:border lg:p-6 lg:transition-opacity lg:data-ending-style:-translate-y-1/2 lg:data-ending-style:opacity-0 lg:data-starting-style:-translate-y-1/2 lg:data-starting-style:opacity-0',
} as const

// An edge anchored panel (left, right, or a bottom sheet) on Base UI Dialog: modal, traps focus, closes on Escape and on a click outside,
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
  readonly side?: 'left' | 'right' | 'bottom'
  readonly finalFocus?: FinalFocus
  readonly children: ReactNode
}) {
  const { close } = useUiStrings()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-backdrop transition-opacity duration-(--motion-fast) data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          finalFocus={finalFocus}
          className={cn(
            'fixed z-50 flex max-w-full flex-col gap-4 overflow-y-auto bg-surface p-4 shadow-overlay transition-transform duration-(--motion-fast) focus-visible:outline-none',
            sides[side],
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
