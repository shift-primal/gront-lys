import type { ComponentProps } from 'react'
import { ChevronDown } from '../icons'
import { cn } from '../lib/cn'
import { useField } from './field'
import { Icon } from './icon'
import { controlStyles } from './input'

// A styled native select: simplest, and best on phones. Escape and the keyboard work as the browser does them.
export function Select({
  className,
  disabled,
  children,
  ...props
}: Omit<
  ComponentProps<'select'>,
  'id' | 'required' | 'aria-describedby' | 'aria-invalid'
>) {
  const field = useField()
  return (
    <span className="relative block">
      <select
        id={field.controlId}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        aria-required={field.required || undefined}
        disabled={disabled ?? field.disabled}
        className={cn(controlStyles, 'appearance-none pr-10', className)}
        {...props}
      >
        {children}
      </select>
      <Icon
        icon={ChevronDown}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-text-muted"
      />
    </span>
  )
}
