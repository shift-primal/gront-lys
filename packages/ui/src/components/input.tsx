import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { useField } from './field'

export const controlStyles =
  'min-h-control w-full rounded-control border-2 border-border-control bg-surface px-3 text-text placeholder:text-text-muted aria-invalid:border-danger disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg disabled:text-disabled-text'

type NativeProps<T extends 'input' | 'textarea'> = Omit<
  ComponentProps<T>,
  'id' | 'required' | 'aria-describedby' | 'aria-invalid'
>

export function Input({ className, disabled, ...props }: NativeProps<'input'>) {
  const field = useField()
  return (
    <input
      id={field.controlId}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      aria-required={field.required || undefined}
      disabled={disabled ?? field.disabled}
      className={cn(controlStyles, className)}
      {...props}
    />
  )
}

export function Textarea({
  className,
  disabled,
  ...props
}: NativeProps<'textarea'>) {
  const field = useField()
  return (
    <textarea
      id={field.controlId}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      aria-required={field.required || undefined}
      disabled={disabled ?? field.disabled}
      className={cn(controlStyles, 'min-h-24 py-2', className)}
      {...props}
    />
  )
}
