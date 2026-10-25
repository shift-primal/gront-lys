import {
  teaCauses,
  teaFoundWhere,
  teaNotRegistered,
  teaRegistrationTypes,
} from '@gront-lys/core/cases'
import type { MemberOption } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Field } from '@gront-lys/ui/field'
import { Input, Textarea } from '@gront-lys/ui/input'
import { Select } from '@gront-lys/ui/select'
import type { ReactNode } from 'react'
import { fieldMessage } from '#/features/cases/form-errors'
import {
  teaCauseLabels,
  teaFoundWhereLabels,
  teaRegistrationLabels,
} from '#/features/cases/labels'
import { weekdayHint } from './weekday-hint'

// The fields of "Meldingen" (spec 0021, AC-2), shared by "Meld TEA-avvik" and the case page's
// edit, which each hold their own TanStack form and hand a field over by name.

export type TeaReportFieldName =
  | 'studentReference'
  | 'trainingOn'
  | 'teacherMemberId'
  | 'course'
  | 'foundOn'
  | 'foundWhere'
  | 'tskReportedOn'
  | 'registrationType'
  | 'cause'
  | 'text'

export type TeaFieldApi = {
  readonly name: string
  readonly state: {
    readonly value: unknown
    readonly meta: { readonly errors: readonly unknown[] }
  }
  readonly handleBlur: () => void
  readonly handleChange: (value: string) => void
}

export type TeaFieldOf = (
  name: TeaReportFieldName,
  render: (field: TeaFieldApi) => ReactNode,
) => ReactNode

function textOf(field: TeaFieldApi): string {
  return typeof field.state.value === 'string' ? field.state.value : ''
}

function DateField({
  field,
  label,
  hint,
  required,
  today,
}: {
  readonly field: TeaFieldApi
  readonly label: string
  readonly hint?: string
  readonly required?: boolean
  readonly today: string
}) {
  return (
    <Field
      label={label}
      hint={
        [hint, weekdayHint(textOf(field))].filter(Boolean).join(' ') ||
        undefined
      }
      required={required}
      error={fieldMessage(field.state.meta.errors, 'date')}
    >
      <Input
        type="date"
        name={field.name}
        max={today}
        value={textOf(field)}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
    </Field>
  )
}

function ChoiceField({
  field,
  label,
  required,
  empty,
  choices,
}: {
  readonly field: TeaFieldApi
  readonly label: string
  readonly required?: boolean
  // The blank first choice; none for a choice that always has a value.
  readonly empty?: string
  readonly choices: readonly {
    readonly value: string
    readonly label: string
  }[]
}) {
  return (
    <Field
      label={label}
      required={required}
      error={fieldMessage(field.state.meta.errors, 'choice')}
    >
      <Select
        name={field.name}
        value={textOf(field)}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      >
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </Select>
    </Field>
  )
}

// The fields in the order of AC-2. `between` (the class and the error type on a new report) sits
// after "Elevnummer". "Når ble opplæringen meldt inn i TSK?" is left out while the error type is
// "Ikke meldt inn"; the form drops its value then. Every free text field carries the hint against
// health information and names (spec 0018, AC-12).
export function TeaReportFields({
  fieldOf,
  between,
  errorType,
  teachers,
  today,
  more,
}: {
  readonly fieldOf: TeaFieldOf
  readonly between?: ReactNode
  // Wraps the optional fields, on a new report only.
  readonly more?: (optional: ReactNode) => ReactNode
  readonly errorType: string | undefined
  readonly teachers: readonly MemberOption[]
  readonly today: string
}) {
  const optional = (
    <>
      {fieldOf('teacherMemberId', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_teacher()}
          empty={m.tea_teacher_none()}
          choices={teachers.map((t) => ({ value: t.id, label: t.name }))}
        />
      ))}
      {fieldOf('course', (field) => (
        <Field
          label={m.tea_field_course()}
          hint={m.tea_hint_course_health()}
          error={fieldMessage(field.state.meta.errors)}
        >
          <Input
            name={field.name}
            autoComplete="off"
            maxLength={200}
            value={textOf(field)}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      ))}
      {errorType === teaNotRegistered
        ? null
        : fieldOf('tskReportedOn', (field) => (
            <DateField
              field={field}
              label={m.tea_field_tsk_reported_on()}
              hint={m.tea_hint_tsk_reported_on()}
              today={today}
            />
          ))}
      {fieldOf('cause', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_cause()}
          empty={m.tea_cause_none()}
          choices={teaCauses.map((key) => ({
            value: key,
            label: teaCauseLabels[key](),
          }))}
        />
      ))}
      {fieldOf('text', (field) => (
        <Field
          label={m.tea_field_text()}
          hint={m.case_hint_health()}
          error={fieldMessage(field.state.meta.errors)}
        >
          <Textarea
            name={field.name}
            rows={5}
            maxLength={4000}
            value={textOf(field)}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      ))}
    </>
  )
  // On a new report the required fields come first and the rest sit behind "Flere detaljer"
  // (spec 0032, AC-20); on the case page the fields keep the order of AC-2.
  if (more) {
    return (
      <>
        {fieldOf('studentReference', (field) => (
          <Field
            label={m.tea_field_student_reference()}
            hint={m.tea_hint_student_reference()}
            error={fieldMessage(field.state.meta.errors)}
            required
          >
            <Input
              name={field.name}
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
              value={textOf(field)}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
            />
          </Field>
        ))}
        {between}
        {fieldOf('trainingOn', (field) => (
          <DateField
            field={field}
            label={m.tea_field_training_on()}
            required
            today={today}
          />
        ))}
        {fieldOf('foundOn', (field) => (
          <DateField
            field={field}
            label={m.tea_field_found_on()}
            required
            today={today}
          />
        ))}
        {fieldOf('foundWhere', (field) => (
          <ChoiceField
            field={field}
            label={m.tea_field_found_where()}
            required
            empty={m.tea_found_where_placeholder()}
            choices={teaFoundWhere.map((key) => ({
              value: key,
              label: teaFoundWhereLabels[key](),
            }))}
          />
        ))}
        {fieldOf('registrationType', (field) => (
          <ChoiceField
            field={field}
            label={m.tea_field_registration_type()}
            required
            choices={teaRegistrationTypes.map((key) => ({
              value: key,
              label: teaRegistrationLabels[key](),
            }))}
          />
        ))}
        {more(optional)}
      </>
    )
  }
  return (
    <>
      {fieldOf('studentReference', (field) => (
        <Field
          label={m.tea_field_student_reference()}
          hint={m.tea_hint_student_reference()}
          error={fieldMessage(field.state.meta.errors)}
          required
        >
          <Input
            name={field.name}
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            value={textOf(field)}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      ))}
      {between}
      {fieldOf('trainingOn', (field) => (
        <DateField
          field={field}
          label={m.tea_field_training_on()}
          required
          today={today}
        />
      ))}
      {fieldOf('teacherMemberId', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_teacher()}
          empty={m.tea_teacher_none()}
          choices={teachers.map((t) => ({ value: t.id, label: t.name }))}
        />
      ))}
      {fieldOf('course', (field) => (
        <Field
          label={m.tea_field_course()}
          hint={m.tea_hint_course_health()}
          error={fieldMessage(field.state.meta.errors)}
        >
          <Input
            name={field.name}
            autoComplete="off"
            maxLength={200}
            value={textOf(field)}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      ))}
      {fieldOf('foundOn', (field) => (
        <DateField
          field={field}
          label={m.tea_field_found_on()}
          required
          today={today}
        />
      ))}
      {fieldOf('foundWhere', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_found_where()}
          required
          empty={m.tea_found_where_placeholder()}
          choices={teaFoundWhere.map((key) => ({
            value: key,
            label: teaFoundWhereLabels[key](),
          }))}
        />
      ))}
      {errorType === teaNotRegistered
        ? null
        : fieldOf('tskReportedOn', (field) => (
            <DateField
              field={field}
              label={m.tea_field_tsk_reported_on()}
              hint={m.tea_hint_tsk_reported_on()}
              today={today}
            />
          ))}
      {fieldOf('registrationType', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_registration_type()}
          required
          choices={teaRegistrationTypes.map((key) => ({
            value: key,
            label: teaRegistrationLabels[key](),
          }))}
        />
      ))}
      {fieldOf('cause', (field) => (
        <ChoiceField
          field={field}
          label={m.tea_field_cause()}
          empty={m.tea_cause_none()}
          choices={teaCauses.map((key) => ({
            value: key,
            label: teaCauseLabels[key](),
          }))}
        />
      ))}
      {fieldOf('text', (field) => (
        <Field
          label={m.tea_field_text()}
          hint={m.case_hint_health()}
          error={fieldMessage(field.state.meta.errors)}
        >
          <Textarea
            name={field.name}
            rows={5}
            maxLength={4000}
            value={textOf(field)}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        </Field>
      ))}
    </>
  )
}
