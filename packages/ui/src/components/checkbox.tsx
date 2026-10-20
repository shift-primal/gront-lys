import type { ComponentProps } from 'react'
import { Check } from '../icons'
import { cn } from '../lib/cn'
import { useField } from './field'
import { Icon } from './icon'

type NativeProps = Omit<
  ComponentProps<'input'>,
  'id' | 'type' | 'required' | 'aria-describedby' | 'aria-invalid' | 'size'
>

// A native checkbox, so forms, phones and screen readers behave as they expect. Its label is the Field's (layout inline).
export function Checkbox({ className, disabled, ...props }: NativeProps) {
  const field = useField()
  return (
    <span className="relative inline-flex size-6 shrink-0">
      <input
        type="checkbox"
        id={field.controlId}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        aria-required={field.required || undefined}
        disabled={disabled ?? field.disabled}
        className={cn(
          'peer m-0 size-6 cursor-pointer appearance-none rounded-control border-2 border-border-control bg-surface checked:border-checked checked:bg-checked aria-invalid:border-danger disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg',
          className,
        )}
        {...props}
      />
      <Icon
        icon={Check}
        size="sm"
        className="pointer-events-none absolute inset-0 m-auto hidden text-on-checked peer-checked:block"
      />
    </span>
  )
}
