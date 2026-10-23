import { createContext, type ReactNode, useContext, useId } from 'react'
import { cn } from '../lib/cn'
import { useField } from './field'

type RadioGroupState = {
  readonly name: string
  readonly value: string | undefined
  readonly defaultValue: string | undefined
  readonly onValueChange: ((value: string) => void) | undefined
  readonly disabled: boolean
  readonly variant: 'list' | 'cards'
}

const RadioGroupContext = createContext<RadioGroupState | undefined>(undefined)

// Sits inside a Field with layout group, which supplies the legend, hint and error.
export function RadioGroup({
  name,
  value,
  defaultValue,
  onValueChange,
  variant = 'list',
  className,
  children,
}: {
  readonly name?: string
  readonly value?: string
  readonly defaultValue?: string
  readonly onValueChange?: (value: string) => void
  // `cards`: each choice is a bordered card with a title and a line under it, two side by side from 768px.
  readonly variant?: 'list' | 'cards'
  readonly className?: string
  readonly children: ReactNode
}) {
  const field = useField()
  const generated = useId()
  return (
    <RadioGroupContext
      value={{
        name: name ?? generated,
        value,
        defaultValue,
        onValueChange,
        disabled: field.disabled,
        variant,
      }}
    >
      <div
        className={cn(
          variant === 'cards' ? 'grid gap-3 md:grid-cols-2' : 'flex flex-col',
          className,
        )}
      >
        {children}
      </div>
    </RadioGroupContext>
  )
}

export function Radio({
  value,
  label,
  description,
  disabled,
}: {
  readonly value: string
  readonly label: string
  // A line under the label, shown in the cards variant.
  readonly description?: string
  readonly disabled?: boolean
}) {
  const group = useContext(RadioGroupContext)
  const field = useField()
  if (!group) throw new Error('A Radio must sit inside a RadioGroup')
  const controlled = group.value !== undefined
  return (
    <label
      className={cn(
        'flex min-h-control cursor-pointer gap-3 has-disabled:cursor-not-allowed has-disabled:text-disabled-text',
        group.variant === 'cards'
          ? 'items-start rounded-control border border-border-control bg-surface p-4 has-checked:border-checked has-checked:bg-hover has-checked:inset-ring-1 has-checked:inset-ring-checked'
          : 'items-center',
      )}
    >
      <span className="relative inline-flex size-6 shrink-0">
        <input
          type="radio"
          name={group.name}
          value={value}
          {...(controlled
            ? { checked: group.value === value }
            : { defaultChecked: group.defaultValue === value })}
          onChange={() => group.onValueChange?.(value)}
          disabled={disabled ?? group.disabled}
          aria-invalid={field.invalid || undefined}
          className="peer m-0 size-6 cursor-pointer appearance-none rounded-full border-2 border-border-control bg-surface checked:border-checked aria-invalid:border-danger disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg"
        />
        <span className="pointer-events-none absolute top-1/2 left-1/2 hidden size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-checked peer-checked:block" />
      </span>
      {description ? (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{label}</span>
          <span className="text-sm text-text-muted">{description}</span>
        </span>
      ) : (
        label
      )}
    </label>
  )
}
