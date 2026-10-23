import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PasswordInput } from '@gront-lys/ui/input'
import { useForm } from '@tanstack/react-form'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import type { AuthFailure } from '#/features/auth/client'
import { firstError, setupFailureMessage } from '#/features/auth/messages'
import { stepUpCancelled, useStepUp } from './step-up'

// A confirm that asks for the password (spec 0014, AC-5): "Slå av", "Sett opp på nytt" and
// "Lag nye koder". Better Auth checks the password; with two factor on, the server also asks for
// a code step up, whose dialog opens inside this one.
export function PasswordDialog<T extends { readonly ok: true }>({
  open,
  onOpenChange,
  title,
  text,
  submit,
  busy,
  danger,
  run,
  onDone,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly title: string
  readonly text: string
  readonly submit: string
  readonly busy: string
  readonly danger?: boolean
  readonly run: (password: string) => Promise<T | AuthFailure>
  readonly onDone: (answer: T) => Promise<void> | void
}) {
  const { withStepUp, dialog } = useStepUp()
  const [failure, setFailure] = useState<string | undefined>()
  const schema = useMemo(
    () => z.object({ password: z.string().min(1, m.field_password_missing()) }),
    [],
  )
  const form = useForm({
    defaultValues: { password: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await withStepUp(() => run(value.password))
      if (answer.ok) {
        form.reset()
        await onDone(answer)
        return
      }
      if (answer.error === stepUpCancelled.error) return
      setFailure(setupFailureMessage(answer))
      form.setFieldValue('password', '')
    },
  })

  // Closing by "Avbryt", Escape or the close button alike clears the password and the refusal
  // (issue 164).
  function change(next: boolean) {
    if (!next) {
      form.reset()
      setFailure(undefined)
    }
    onOpenChange(next)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={change}
      title={title}
      description={text}
      holdsUnsavedInput
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="password">
          {(field) => (
            <Field
              label={m.auth_password()}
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
        <InlineStatus tone="danger">{failure}</InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => change(false)}
              >
                {m.ui_cancel()}
              </Button>
              <Button
                type="submit"
                variant={danger ? 'danger' : undefined}
                disabled={submitting}
              >
                {submitting ? busy : submit}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
      {dialog}
    </Dialog>
  )
}
