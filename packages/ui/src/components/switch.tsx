import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { useField } from './field'

type NativeProps = Omit<
  ComponentProps<'input'>,
  | 'id'
  | 'type'
  | 'role'
  | 'required'
  | 'aria-describedby'
  | 'aria-invalid'
  | 'size'
>

// A native checkbox with role switch. The thumb moves as well as changes colour, so the state shows in forced colors too.
export function Switch({ className, disabled, ...props }: NativeProps) {
  const field = useField()
  return (
    <span className="relative inline-flex h-7 w-12 shrink-0">
      <input
        type="checkbox"
        // biome-ignore lint/a11y/useAriaPropsForRole: a native checkbox exposes its checked state, so aria-checked is not needed
        role="switch"
        id={field.controlId}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        disabled={disabled ?? field.disabled}
        className={cn(
          'peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      />
      <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-border-control bg-surface transition-colors duration-150 peer-checked:border-primary peer-checked:bg-primary peer-disabled:border-transparent peer-disabled:bg-disabled-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-focus-visible:outline-solid" />
      <span className="pointer-events-none absolute top-1/2 left-1 size-4 -translate-y-1/2 rounded-full bg-border-control transition-transform duration-150 peer-checked:translate-x-5 peer-checked:bg-on-primary peer-disabled:bg-disabled-text" />
    </span>
  )
}
