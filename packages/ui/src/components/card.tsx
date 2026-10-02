import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

// A plain surface for one group of content. No shadow: shadows belong to popovers, drawers and dialogs.
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-card border border-border bg-surface p-4 text-text md:p-6',
        className,
      )}
      {...props}
    />
  )
}
