import { type NewFollowUpForm, newFollowUpFormFor } from '@gront-lys/core/cases'
import type { MemberOption } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { caseErrorText } from './case-words'
import { fieldMessage } from './form-errors'
import { createFollowUp } from './server'

// What a refused create shows: the words of a rule core checked, else "try again".
function createFailure(error: string): string {
  return error === 'due_in_past' ||
    error === 'owner_not_active' ||
    error === 'forbidden'
    ? caseErrorText(error)
    : m.follow_up_failed()
}

// /s/<slug>/tiltak/ny (spec 0019, AC-2): "Tittel", "Ansvarlig" (the creator unless they pick
// another) and "Frist" (not before today). The browser makes the case id when the form mounts, so
// a double click or a retry lands on the one case it made.
export function FollowUpPage({
  schoolSlug,
  members,
  creatorMemberId,
  today,
}: {
  readonly schoolSlug: string
  readonly members: readonly MemberOption[]
  readonly creatorMemberId: string
  readonly today: string
}) {
  const navigate = useNavigate()
  const [id, setId] = useState(() => crypto.randomUUID())
  const [failure, setFailure] = useState<string | undefined>()

  const defaultValues: NewFollowUpForm = {
    id,
    title: '',
    ownerMemberId: creatorMemberId,
    dueOn: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: newFollowUpFormFor(today) },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await createFollowUp({
        data: {
          id,
          title: value.title,
          ownerMemberId: String(value.ownerMemberId ?? ''),
          dueOn: String(value.dueOn ?? ''),
          slug: schoolSlug,
        },
      }).catch(() => undefined)
      if (!answer?.ok) {
        setFailure(
          answer && 'error' in answer
            ? createFailure(answer.error)
            : m.follow_up_failed(),
        )
        return
      }
      const { reference } = answer.value
      setId(crypto.randomUUID())
      form.reset()
      toast({ title: m.follow_up_done({ reference }) })
      await navigate({
        to: '/s/$schoolSlug/sak/$reference',
        params: { schoolSlug, reference },
      })
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.follow_up_new_title()}
        lead={m.follow_up_new_lead()}
      />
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
                label={m.follow_up_field_title()}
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
          <form.Field name="ownerMemberId">
            {(field) => (
              <Field
                label={m.follow_up_field_owner()}
                hint={m.follow_up_hint_owner()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Select
                  name={field.name}
                  value={String(field.state.value ?? '')}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="dueOn">
            {(field) => (
              <Field
                label={m.follow_up_field_due()}
                hint={m.follow_up_hint_due()}
                error={fieldMessage(field.state.meta.errors)}
                required
              >
                <Input
                  type="date"
                  name={field.name}
                  min={today}
                  value={String(field.state.value ?? '')}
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
                  {submitting ? m.follow_up_busy() : m.follow_up_submit()}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </Card>
    </div>
  )
}
