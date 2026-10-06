import { Field } from '@gront-lys/ui/field'
import { Input } from '@gront-lys/ui/input'
import { schoolFieldError } from './words'

type FieldApi = {
  readonly name: string
  readonly state: {
    readonly value: string | undefined
    readonly meta: { readonly errors: readonly unknown[] }
  }
  readonly handleBlur: () => void
  readonly handleChange: (value: string) => void
}

// One text input of a school section, its label, hint and the words of its first issue.
export function TextField({
  field,
  label,
  hint,
  required,
  maxLength,
  type,
  inputMode,
  autoComplete,
}: {
  readonly field: FieldApi
  readonly label: string
  readonly hint?: string
  readonly required?: boolean
  readonly maxLength: number
  readonly type?: 'text' | 'email' | 'tel'
  readonly inputMode?: 'numeric' | 'tel' | 'email'
  readonly autoComplete?: string
}) {
  return (
    <Field
      label={label}
      hint={hint}
      required={required}
      error={schoolFieldError(field.name, field.state.meta.errors)}
    >
      <Input
        name={field.name}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete ?? 'off'}
        maxLength={maxLength}
        value={field.state.value ?? ''}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
    </Field>
  )
}
