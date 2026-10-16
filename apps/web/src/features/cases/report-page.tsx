import {
  deviationCategories,
  deviationFoundBy,
  type ReportDeviationForm,
  reportDeviationFormFor,
  severities,
  vehicleCategory,
} from '@gront-lys/core/cases'
import type { ClassOption, MemberOption } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { categoryLabel, foundByLabels, severityLabel } from './labels'
import { reportDeviation } from './server'

// What a refused report shows: the words of a rule core checked, else "try again".
function reportFailure(error: string): string {
  return error === 'date_in_future' ||
    error === 'invalid_category' ||
    error === 'member_not_found'
    ? caseErrorText(error)
    : m.report_failed()
}

// /s/<slug>/meld-avvik (spec 0007, AC-1, AC-2; spec 0018, AC-3, AC-12). The browser makes the
// case id when the form mounts, so a double click or a retry lands on the one case it made.
// `today` is Europe/Oslo by the server's clock, the date's default and its latest value.
export function ReportPage({
  schoolSlug,
  classes,
  teachers,
  today,
}: {
  readonly schoolSlug: string
  readonly classes: readonly ClassOption[]
  readonly teachers: readonly MemberOption[]
  readonly today: string
}) {
  const navigate = useNavigate()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()

  const defaultValues: ReportDeviationForm = {
    id,
    category: '',
    title: '',
    occurredOn: today,
    vehicle: '',
    foundBy: '',
    suggestedAffectedMemberId: '',
    severity: '',
    classCode: '',
    text: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: reportDeviationFormFor(today) },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      // A vehicle typed and then hidden by a category change is not sent (AC-3).
      const vehicle =
        value.category === vehicleCategory ? value.vehicle : undefined
      // A failed request gets the same message; the form id makes trying again safe.
      const answer = await reportDeviation({
        data: { ...value, vehicle, id, slug: schoolSlug },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? reportFailure(answer.error)
            : m.report_failed(),
        )
        return
      }
      const { reference } = answer.value
      // The next report from this page is a new case.
      setId(crypto.randomUUID())
      form.reset()
      toast({ title: m.report_done({ reference }) })
      await navigate({
        to: '/s/$schoolSlug/sak/$reference',
        params: { schoolSlug, reference },
      })
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.report_title()} lead={m.report_lead()} />
      <Card className="max-w-text">
        <form
          method="post"
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="category">
            {(field) => (
              <Field
                label={m.report_field_category()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_category_placeholder()}</option>
                  {deviationCategories.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel('deviation', category)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="title">
            {(field) => (
              <Field
                label={m.report_field_title()}
                hint={m.report_hint_title()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  name={field.name}
                  autoComplete="off"
                  maxLength={200}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="occurredOn">
            {(field) => (
              <Field
                label={m.report_field_occurred()}
                hint={m.report_hint_occurred()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Input
                  type="date"
                  name={field.name}
                  max={today}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(s) => s.values.category}>
            {(category) =>
              category === vehicleCategory ? (
                <form.Field name="vehicle">
                  {(field) => (
                    <Field
                      label={m.report_field_vehicle()}
                      hint={m.report_hint_vehicle()}
                      error={fieldMessage(field.state.meta.errors)}
                    >
                      <Input
                        name={field.name}
                        autoComplete="off"
                        maxLength={40}
                        value={field.state.value ?? ''}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>
          <form.Field name="foundBy">
            {(field) => (
              <Field
                label={m.report_field_found_by()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_found_by_none()}</option>
                  {deviationFoundBy.map((key) => (
                    <option key={key} value={key}>
                      {foundByLabels[key]()}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="suggestedAffectedMemberId">
            {(field) => (
              <Field
                label={m.report_field_affected()}
                hint={m.report_hint_affected()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_affected_none()}</option>
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="severity">
            {(field) => (
              <Field
                label={m.report_field_severity()}
                hint={m.report_hint_severity()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{severityLabel(undefined)}</option>
                  {severities.map((severity) => (
                    <option key={severity} value={severity}>
                      {severityLabel(severity)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="classCode">
            {(field) => (
              <Field
                label={m.report_field_class()}
                hint={m.report_hint_class()}
                error={fieldMessage(field.state.meta.errors)}
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">{m.report_class_none()}</option>
                  {classes.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.report_field_text()}
                hint={m.case_hint_health()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Textarea
                  name={field.name}
                  rows={6}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? m.report_busy() : m.report_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </Card>
    </div>
  )
}
