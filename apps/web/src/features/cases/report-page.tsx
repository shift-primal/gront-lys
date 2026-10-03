import {
  type ReportDeviationForm,
  reportDeviationForm,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, Textarea } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { fieldMessage } from './form-errors'
import { reportDeviation } from './server'

// /s/<slug>/meld-avvik (spec 0007, AC-1, AC-2). The browser makes the case id when the form
// mounts, so a double click or a retry lands on the one case it made.
export function ReportPage({ schoolSlug }: { readonly schoolSlug: string }) {
  const navigate = useNavigate()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()

  const defaultValues: ReportDeviationForm = { id, title: '', text: '' }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: reportDeviationForm },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await reportDeviation({
        data: { ...value, id, slug: schoolSlug },
      })
      if (!answer.ok) {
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
