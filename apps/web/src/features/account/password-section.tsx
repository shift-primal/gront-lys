import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus, type StatusTone } from '@gront-lys/ui/inline-status'
import { PasswordGroup, PasswordInput } from '@gront-lys/ui/input'
import { SectionBlock } from '@gront-lys/ui/section-block'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { changePassword } from '#/features/auth/client'
import {
  changePasswordFailureMessage,
  firstError,
} from '#/features/auth/messages'
import { stepUpCancelled, useStepUp } from './step-up'

type Outcome = { readonly tone: StatusTone; readonly text: string }

// "Bytt passord" on /konto (spec 0014, AC-9): the current password, a new one and the new one
// again. With two factor on, the server asks for a code step up first. Every other session
// ends, and so does every remembered browser.
export function PasswordSection() {
  const router = useRouter()
  const { withStepUp, dialog } = useStepUp()
  const [outcome, setOutcome] = useState<Outcome | undefined>()
  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, m.field_password_missing()),
          newPassword: z
            .string()
            .min(minPasswordLength, m.reset_too_short())
            .max(maxPasswordLength, m.reset_too_long()),
          repeat: z.string(),
        })
        .refine((v) => v.repeat === v.newPassword, {
          path: ['repeat'],
          message: m.password_repeat_mismatch(),
        }),
    [],
  )
  const form = useForm({
    defaultValues: { currentPassword: '', newPassword: '', repeat: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setOutcome(undefined)
      const answer = await withStepUp(() =>
        changePassword({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
        }),
      )
      if (!answer.ok && answer.error === stepUpCancelled.error) return
      if (answer.ok) {
        form.reset()
        setOutcome({ tone: 'ok', text: m.password_changed() })
        await router.invalidate()
        return
      }
      setOutcome({ tone: 'danger', text: changePasswordFailureMessage(answer) })
    },
  })

  return (
    <SectionBlock title={m.password_title()}>
      <p className="text-text-muted">{m.password_lead()}</p>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <PasswordGroup>
          <form.Field name="currentPassword">
            {(field) => (
              <Field
                label={m.password_current()}
                error={firstError(field.state.meta.errors)}
              >
                <PasswordInput
                  name={field.name}
                  autoComplete="current-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="newPassword">
            {(field) => (
              <Field
                label={m.auth_new_password()}
                hint={m.auth_new_password_hint()}
                error={firstError(field.state.meta.errors)}
              >
                <PasswordInput
                  toggle={false}
                  name={field.name}
                  autoComplete="new-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="repeat">
            {(field) => (
              <Field
                label={m.password_repeat()}
                error={firstError(field.state.meta.errors)}
              >
                <PasswordInput
                  toggle={false}
                  name={field.name}
                  autoComplete="new-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
        </PasswordGroup>
        <InlineStatus tone={outcome?.tone ?? 'ok'}>
          {outcome?.text}
        </InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div>
              <Button type="submit" disabled={submitting}>
                {submitting ? m.password_changing() : m.password_change()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
      {dialog}
    </SectionBlock>
  )
}
