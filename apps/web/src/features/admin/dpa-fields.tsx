import { m } from '@gront-lys/i18n/messages'
import { Field } from '@gront-lys/ui/field'
import { Input } from '@gront-lys/ui/input'
import type { DpaValues } from './form-words'

// The agreement's three fields (spec 0008, AC-5, AC-6), shared by the new school form and the
// school's admin page. The form around them owns the values and the checks.
export function DpaInputs({
  values,
  errors,
  onChange,
}: {
  readonly values: DpaValues
  readonly errors: Partial<Record<keyof DpaValues, string>>
  readonly onChange: (values: DpaValues) => void
}) {
  return (
    <>
      <Field label={m.dpa_field_signed_on()} error={errors.signedOn}>
        <Input
          type="date"
          name="dpaSignedOn"
          value={values.signedOn}
          onChange={(e) => onChange({ ...values, signedOn: e.target.value })}
        />
      </Field>
      <Field
        label={m.dpa_field_version()}
        hint={m.dpa_field_version_hint()}
        error={errors.agreementVersion}
      >
        <Input
          name="dpaVersion"
          autoComplete="off"
          maxLength={40}
          value={values.agreementVersion}
          onChange={(e) =>
            onChange({ ...values, agreementVersion: e.target.value })
          }
        />
      </Field>
      <Field
        label={m.dpa_field_signed_by()}
        hint={m.dpa_field_signed_by_hint()}
        error={errors.signedBy}
      >
        <Input
          name="dpaSignedBy"
          autoComplete="off"
          maxLength={120}
          value={values.signedBy}
          onChange={(e) => onChange({ ...values, signedBy: e.target.value })}
        />
      </Field>
    </>
  )
}
