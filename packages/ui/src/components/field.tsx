import { createContext, type ReactNode, useContext, useId } from 'react'
import { CircleAlert } from '../icons'
import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'
import { Icon } from './icon'

type FieldState = {
  readonly controlId: string
  readonly describedBy: string | undefined
  readonly invalid: boolean
  readonly required: boolean
  readonly disabled: boolean
}

const FieldContext = createContext<FieldState | undefined>(undefined)

// What a control reads from the Field around it: its id, the linked hint and error, and its state.
export function useField(): FieldState {
  const field = useContext(FieldContext)
  if (!field) throw new Error('A form control must sit inside a Field')
  return field
}

type FieldLayout = 'stacked' | 'inline' | 'group'

// Every control sits in a Field with a visible label (spec 0005, AC-6). Hint and error are linked with
// aria-describedby; an error starts with an icon and the words of the error, never colour alone.
// `stacked`: label above (input, textarea, select). `inline`: label after the control (checkbox, switch).
// `group`: a fieldset with a legend (radio group).
export function Field({
  label,
  hint,
  error,
  required = false,
  disabled = false,
  layout = 'stacked',
  className,
  children,
}: {
  readonly label: string
  readonly hint?: string
  readonly error?: string
  readonly required?: boolean
  readonly disabled?: boolean
  readonly layout?: FieldLayout
  readonly className?: string
  readonly children: ReactNode
}) {
  const { required: requiredText } = useUiStrings()
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const state: FieldState = {
    controlId: id,
    describedBy,
    invalid: Boolean(error),
    required,
    disabled,
  }

  // "Påkrevd" is for the eye; the control says it with `aria-required`, so the accessible name
  // stays the label alone ("Dato", not "DatoPåkrevd").
  const labelContent = (
    <>
      {label}
      {required ? (
        <span
          aria-hidden="true"
          className="ml-2 text-sm font-normal text-text-muted"
        >
          {requiredText}
        </span>
      ) : null}
    </>
  )

  const hintNode = hint ? (
    <p id={hintId} className="text-sm text-text-muted">
      {hint}
    </p>
  ) : null

  // Not a live region: the app moves focus to the first field with an error after a refused submit,
  // which reads the error through `aria-describedby`, so six empty fields are not six alerts at once.
  const errorNode = error ? (
    <p
      id={errorId}
      className="flex items-start gap-2 text-sm font-medium text-danger"
    >
      <Icon icon={CircleAlert} size="sm" className="mt-0.5" />
      <span>{error}</span>
    </p>
  ) : null

  if (layout === 'group') {
    const labelId = `${id}-label`
    return (
      <FieldContext value={state}>
        <div
          data-field
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={state.invalid || undefined}
          aria-required={required || undefined}
          className={cn('flex min-w-0 flex-col gap-2', className)}
        >
          <span id={labelId} className="mb-1 font-medium">
            {labelContent}
          </span>
          {hintNode}
          {children}
          {errorNode}
        </div>
      </FieldContext>
    )
  }

  const labelClass = cn('font-medium', disabled && 'text-disabled-text')

  return (
    <FieldContext value={state}>
      <div data-field className={cn('flex min-w-0 flex-col gap-2', className)}>
        {layout === 'stacked' ? (
          <label htmlFor={id} className={labelClass}>
            {labelContent}
          </label>
        ) : null}
        {hintNode && layout === 'stacked' ? hintNode : null}
        {layout === 'inline' ? (
          <div className="flex min-h-control items-center gap-3">
            {children}
            {/* The label fills the row's height, so the whole row is the control's target. */}
            <label
              htmlFor={id}
              className={cn(labelClass, 'flex items-center self-stretch')}
            >
              {labelContent}
            </label>
          </div>
        ) : (
          children
        )}
        {hintNode && layout === 'inline' ? hintNode : null}
        {errorNode}
      </div>
    </FieldContext>
  )
}
