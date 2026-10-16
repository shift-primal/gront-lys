import { Menu as BaseMenu } from '@base-ui/react/menu'
import type { ComponentProps, ReactNode } from 'react'
import { Check } from '../icons'
import { cn } from '../lib/cn'
import { buttonStyles } from './button'
import { Icon } from './icon'

// A menu on Base UI: arrow keys move, Escape and a click outside close it, focus returns to the trigger (spec 0005, AC-5).
export const Menu = BaseMenu.Root

type TriggerBase = Omit<
  ComponentProps<typeof BaseMenu.Trigger>,
  'className' | 'aria-label'
> & {
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  readonly className?: string
}

// An icon only trigger has no visible text, so TypeScript asks for its accessible name, as Button does.
export function MenuTrigger({
  variant = 'secondary',
  iconOnly,
  className,
  ...props
}:
  | (TriggerBase & {
      readonly iconOnly?: false
      readonly 'aria-label'?: string
    })
  | (TriggerBase & {
      readonly iconOnly: true
      readonly 'aria-label': string
    })) {
  return (
    <BaseMenu.Trigger
      className={cn(buttonStyles({ variant, iconOnly }), className)}
      {...props}
    />
  )
}

export function MenuContent({
  align = 'start',
  side = 'bottom',
  children,
}: {
  readonly align?: 'start' | 'center' | 'end'
  readonly side?: 'top' | 'bottom' | 'left' | 'right'
  readonly children: ReactNode
}) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        align={align}
        side={side}
        sideOffset={4}
        className="z-50"
      >
        <BaseMenu.Popup className="min-w-48 rounded-card border border-border bg-surface p-1 text-text shadow-popover focus-visible:outline-none">
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

const itemStyles =
  'flex min-h-control cursor-default select-none items-center gap-2 rounded-control px-3 text-base data-highlighted:bg-nav-current-bg'

export function MenuItem({
  className,
  ...props
}: Omit<ComponentProps<typeof BaseMenu.Item>, 'className'> & {
  readonly className?: string
}) {
  return <BaseMenu.Item className={cn(itemStyles, className)} {...props} />
}

export const MenuRadioGroup = BaseMenu.RadioGroup

// `closeOnClick` for a choice that also navigates, like the school switcher; a setting such as the
// theme keeps the menu open so the change shows behind it.
export function MenuRadioItem({
  value,
  closeOnClick = false,
  children,
}: {
  readonly value: string
  readonly closeOnClick?: boolean
  readonly children: ReactNode
}) {
  return (
    <BaseMenu.RadioItem
      value={value}
      closeOnClick={closeOnClick}
      className={itemStyles}
    >
      <span className="inline-flex size-5 items-center justify-center">
        <BaseMenu.RadioItemIndicator>
          <Icon icon={Check} size="sm" />
        </BaseMenu.RadioItemIndicator>
      </span>
      {children}
    </BaseMenu.RadioItem>
  )
}

export const MenuGroup = BaseMenu.Group

// The visible name of a group, read out as its label. It must sit inside the `MenuGroup` or
// `MenuRadioGroup` it names, which picks it up by context.
export function MenuGroupLabel({ children }: { readonly children: ReactNode }) {
  return (
    <BaseMenu.GroupLabel className="px-3 pt-2 pb-1 text-sm text-text-muted">
      {children}
    </BaseMenu.GroupLabel>
  )
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="my-1 h-px bg-border" />
}
