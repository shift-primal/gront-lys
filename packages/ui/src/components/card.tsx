import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

// A flat surface (padding 16 on a phone, 20 from 768px) for one group of content. No shadow: shadows belong to popovers, drawers and dialogs.
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-card border border-border bg-surface p-4 text-text md:p-5',
        className,
      )}
      {...props}
    />
  )
}
