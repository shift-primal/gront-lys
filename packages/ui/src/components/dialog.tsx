import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import type { ReactNode } from 'react'
import { X } from '../icons'
import { useUiStrings } from '../strings'
import { buttonStyles } from './button'
import { Icon } from './icon'

// A modal dialog on Base UI: traps focus, Escape closes it, and focus returns to the control that opened it.
// A click outside closes it unless `holdsUnsavedInput` is set (spec 0005, AC-5). `onClosed` runs once the
// close has finished, focus returned included, so a link in the dialog can then move focus to where it points.
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  holdsUnsavedInput = false,
  children,
  footer,
  onClosed,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly title: string
  readonly description?: string
  readonly holdsUnsavedInput?: boolean
  readonly children?: ReactNode
  readonly footer?: ReactNode
  readonly onClosed?: () => void
}) {
  const { close } = useUiStrings()
  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={onOpenChange}
      disablePointerDismissal={holdsUnsavedInput}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClosed?.()
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-backdrop transition-opacity duration-(--motion-fast) data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4">
          <BaseDialog.Popup className="flex max-h-full w-full max-w-text flex-col gap-4 overflow-y-auto rounded-overlay border border-border bg-surface p-6 text-text shadow-overlay transition-opacity duration-(--motion-fast) focus-visible:outline-none data-ending-style:opacity-0 data-starting-style:opacity-0">
            <div className="flex items-start justify-between gap-2">
              <BaseDialog.Title className="pt-1.5 text-lg font-semibold">
                {title}
              </BaseDialog.Title>
              <BaseDialog.Close
                aria-label={close}
                className={buttonStyles({ variant: 'ghost', iconOnly: true })}
              >
                <Icon icon={X} />
              </BaseDialog.Close>
            </div>
            {description ? (
              <BaseDialog.Description className="text-text-muted">
                {description}
              </BaseDialog.Description>
            ) : null}
            {children}
            {footer ? (
              <div className="-mx-6 mt-2 flex flex-wrap justify-end gap-3 border-t border-border px-6 pt-4">
                {footer}
              </div>
            ) : null}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
