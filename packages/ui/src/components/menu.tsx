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
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'avatar'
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
        <BaseMenu.Popup className="min-w-48 origin-(--transform-origin) rounded-overlay border border-border bg-surface py-1.5 text-text shadow-overlay transition duration-(--motion-fast) ease-ui focus-visible:outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

const itemStyles =
  'flex min-h-11 cursor-default select-none items-center gap-2 px-4 text-base font-medium data-highlighted:bg-hover'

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
    <BaseMenu.GroupLabel className="px-4 pt-2.5 pb-0.5 text-xs font-bold uppercase tracking-label text-text-muted">
      {children}
    </BaseMenu.GroupLabel>
  )
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="my-1 h-px bg-border" />
}

// A few choices side by side as pressed buttons, like Tema's Lys, Mørk and System (spec 0032,
// AC-5). Each is a radio item, so arrow keys still move through the menu and it says which is
// chosen; it stays open, so the change shows behind it.
export function MenuChoices({
  label,
  value,
  onValueChange,
  children,
}: {
  readonly label: ReactNode
  readonly value: string
  readonly onValueChange: (value: unknown) => void
  readonly children: ReactNode
}) {
  return (
    <BaseMenu.RadioGroup value={value} onValueChange={onValueChange}>
      <MenuGroupLabel>{label}</MenuGroupLabel>
      <div className="grid grid-cols-3 gap-1.5 px-4 pt-1.5 pb-2.5">
        {children}
      </div>
    </BaseMenu.RadioGroup>
  )
}

export function MenuChoice({
  value,
  children,
}: {
  readonly value: string
  readonly children: ReactNode
}) {
  return (
    <BaseMenu.RadioItem
      value={value}
      closeOnClick={false}
      className="flex min-h-10 cursor-default select-none items-center justify-center rounded-control border border-border text-sm font-medium data-checked:border-primary data-checked:bg-primary data-checked:font-semibold data-checked:text-on-primary data-highlighted:not-data-checked:bg-hover"
    >
      {children}
    </BaseMenu.RadioItem>
  )
}

// Who the menu belongs to, at its top: a name and a muted line. Not an item.
export function MenuHeading({
  title,
  meta,
}: {
  readonly title: ReactNode
  readonly meta?: ReactNode
}) {
  return (
    <div className="mb-1.5 border-b border-border px-4 pt-2 pb-2.5">
      <p className="font-semibold">{title}</p>
      {meta ? <p className="text-sm text-text-muted">{meta}</p> : null}
    </div>
  )
}
