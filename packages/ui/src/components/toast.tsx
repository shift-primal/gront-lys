import { Toast as BaseToast } from '@base-ui/react/toast'
import type { ReactNode } from 'react'
import { X } from '../icons'
import { useUiStrings } from '../strings'
import { buttonStyles } from './button'
import { Icon } from './icon'

const manager = BaseToast.createToastManager()

// A toast is for low importance or background results only ("Utkast lagret automatisk"). An error never
// appears only here; it shows inline next to what failed (spec 0005, AC-7).
const MIN_TIMEOUT_MS = 8000

export function toast({
  title,
  description,
  timeout = MIN_TIMEOUT_MS,
}: {
  readonly title: string
  readonly description?: string
  readonly timeout?: number
}): string {
  return manager.add({
    title,
    description,
    priority: 'low',
    timeout: Math.max(timeout, MIN_TIMEOUT_MS),
  })
}

function ToastList() {
  const { toasts } = BaseToast.useToastManager()
  const { close, notifications } = useUiStrings()
  return (
    <BaseToast.Viewport
      aria-label={notifications}
      className="fixed inset-x-4 bottom-toast z-50 mx-auto flex flex-col gap-2 md:w-112 lg:inset-x-auto lg:right-6"
    >
      {toasts.map((item) => (
        <BaseToast.Root
          key={item.id}
          toast={item}
          className="flex items-start gap-3 rounded-overlay border border-border bg-surface py-3 ps-4 pe-2 text-text shadow-overlay transition duration-(--motion-base) ease-ui data-ending-style:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0"
        >
          <BaseToast.Content className="min-w-0 flex-1">
            <BaseToast.Title className="font-medium" />
            <BaseToast.Description className="text-sm text-text-muted" />
          </BaseToast.Content>
          <BaseToast.Close
            aria-label={close}
            className={buttonStyles({ variant: 'ghost', iconOnly: true })}
          >
            <Icon icon={X} />
          </BaseToast.Close>
        </BaseToast.Root>
      ))}
    </BaseToast.Viewport>
  )
}

// One provider near the root. The timeout pauses while a toast is hovered or focused, and F6 jumps to the toasts.
export function ToastRegion({ children }: { readonly children?: ReactNode }) {
  return (
    <BaseToast.Provider toastManager={manager} timeout={MIN_TIMEOUT_MS}>
      {children}
      <BaseToast.Portal>
        <ToastList />
      </BaseToast.Portal>
    </BaseToast.Provider>
  )
}
