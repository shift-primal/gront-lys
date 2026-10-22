import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

// Tabs on Base UI: arrow keys move between tabs, the panel is the next Tab stop (spec 0005, AC-5).
// The chosen tab is shown by a thick line under it as well as by weight, never by colour alone.
// The list scrolls sideways, which clips anything drawn outside it, so the focus ring is drawn
// inside the tab.
export const Tabs = BaseTabs.Root

// The list needs an accessible name, so TypeScript asks for one.
export function TabsList({
  label,
  className,
  ...props
}: Omit<ComponentProps<typeof BaseTabs.List>, 'aria-label' | 'className'> & {
  readonly label: string
  readonly className?: string
}) {
  return (
    <BaseTabs.List
      aria-label={label}
      className={cn(
        'flex max-w-full gap-1 overflow-x-auto border-b border-border',
        className,
      )}
      {...props}
    />
  )
}

export function TabsTab({
  className,
  ...props
}: Omit<ComponentProps<typeof BaseTabs.Tab>, 'className'> & {
  readonly className?: string
}) {
  return (
    <BaseTabs.Tab
      className={cn(
        'inline-flex min-h-control shrink-0 cursor-pointer items-center border-b-4 border-transparent px-4 text-base font-medium text-text-muted transition-colors duration-(--motion-fast) ease-ui enabled:hover:bg-hover focus-visible:-outline-offset-4 data-active:border-primary data-active:font-semibold data-active:text-text',
        className,
      )}
      {...props}
    />
  )
}

export function TabsPanel({
  className,
  ...props
}: Omit<ComponentProps<typeof BaseTabs.Panel>, 'className'> & {
  readonly className?: string
}) {
  return <BaseTabs.Panel className={cn('pt-4', className)} {...props} />
}
