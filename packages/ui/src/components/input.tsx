import { type ComponentProps, useState } from 'react'
import { Eye, EyeOff } from '../icons'
import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'
import { Button } from './button'
import { useField } from './field'
import { Icon } from './icon'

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

// A password field with a show and hide toggle (spec 0006, AC-16). The toggle is a real button
// with `aria-pressed`, so its state is read out, and it never submits the form.
export function PasswordInput({
  className,
  disabled,
  ...props
}: Omit<NativeProps<'input'>, 'type'>) {
  const field = useField()
  const { showPassword } = useUiStrings()
  const [shown, setShown] = useState(false)
  return (
    <div className="flex min-w-0 items-stretch gap-2">
      <input
        id={field.controlId}
        type={shown ? 'text' : 'password'}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        aria-required={field.required || undefined}
        disabled={disabled ?? field.disabled}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(controlStyles, 'min-w-0 flex-1', className)}
        {...props}
      />
      <Button
        variant="secondary"
        iconOnly
        aria-label={showPassword}
        aria-pressed={shown}
        aria-controls={field.controlId}
        disabled={disabled ?? field.disabled}
        onClick={() => setShown((s) => !s)}
      >
        <Icon icon={shown ? EyeOff : Eye} />
      </Button>
    </div>
  )
}
