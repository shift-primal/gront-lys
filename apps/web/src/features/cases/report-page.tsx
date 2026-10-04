import {
  type ReportDeviationForm,
  reportDeviationForm,
  severities,
} from '@gront-lys/core/cases'
import type { ClassOption } from '@gront-lys/db'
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
import { fieldMessage } from './form-errors'
import { severityLabel } from './labels'
import { reportDeviation } from './server'

// /s/<slug>/meld-avvik (spec 0007, AC-1, AC-2). The browser makes the case id when the form
// mounts, so a double click or a retry lands on the one case it made.
export function ReportPage({
  schoolSlug,
  classes,
}: {
  readonly schoolSlug: string
  readonly classes: readonly ClassOption[]
}) {
  const navigate = useNavigate()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()

  const defaultValues: ReportDeviationForm = {
    id,
    title: '',
    text: '',
    severity: '',
    classCode: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: reportDeviationForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      // A failed request gets the same message; the form id makes trying again safe.
      const answer = await reportDeviation({
        data: { ...value, id, slug: schoolSlug },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(m.report_failed())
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
          <form.Field name="title">
            {(field) => (
              <Field
                label={m.report_field_title()}
                hint={m.form_hint_no_names()}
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
          <form.Field name="text">
            {(field) => (
              <Field
                label={m.report_field_text()}
                hint={m.form_hint_no_names()}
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
