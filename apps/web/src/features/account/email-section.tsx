import { retryMinutes } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus, type StatusTone } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { useForm } from '@tanstack/react-form'
import { useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { emailSchema, firstError } from '#/features/auth/messages'
import { cancelEmailChange, requestEmailChange } from './email-change'
import { stepUpCancelled, useStepUp } from './step-up'

export type EmailState = {
  readonly email: string
  readonly pendingEmail: string | undefined
  readonly emailEnabled: boolean
}

type Outcome = { readonly tone: StatusTone; readonly text: string }

// "Bytt e-post" on /konto (spec 0014, AC-10), behind step up. The old address approves first
// when it is verified; until the last link is used, the old address still signs in, and the
// pending one shows here with "Avbryt".
export function EmailSection({ state }: { readonly state: EmailState }) {
  const router = useRouter()
  const { withStepUp, dialog } = useStepUp()
  const [outcome, setOutcome] = useState<Outcome | undefined>()
  const [cancelling, setCancelling] = useState(false)
  const schema = useMemo(
    () =>
      z.object({
        newEmail: emailSchema().pipe(
          z.string().max(254, m.account_email_too_long()),
        ),
      }),
    [],
  )
  const form = useForm({
    defaultValues: { newEmail: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setOutcome(undefined)
      const newEmail = value.newEmail.trim().toLowerCase()
      const answer = await withStepUp(() =>
        requestEmailChange({ data: { newEmail } }),
      )
      if (answer === stepUpCancelled) return
      if (answer.ok) {
        form.reset()
        setOutcome({
          tone: 'ok',
          text:
            answer.value.sentTo === 'current'
              ? m.account_email_sent_current({ email: state.email })
              : m.account_email_sent_new({ email: newEmail }),
        })
        await router.invalidate()
        return
      }
      setOutcome({ tone: 'danger', text: emailChangeFailure(answer) })
    },
  })

  async function cancel() {
    setCancelling(true)
    try {
      const answer = await cancelEmailChange({ data: {} })
      setOutcome(
        answer.ok
          ? { tone: 'ok', text: m.account_email_cancelled() }
          : { tone: 'danger', text: m.admin_failed() },
      )
      await router.invalidate()
    } catch {
      setOutcome({ tone: 'danger', text: m.admin_failed() })
    } finally {
      setCancelling(false)
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold">{m.account_email_title()}</h2>
        <p className="mt-1 text-text-muted">{m.account_email_lead()}</p>
      </div>
      <p className="flex flex-wrap gap-x-2">
        <span className="text-text-muted">{m.account_email_current()}</span>
        <span className="font-semibold break-all">{state.email}</span>
      </p>
      {state.pendingEmail ? (
        <div className="flex flex-wrap items-center gap-3">
          <InlineStatus tone="info">
            {m.account_email_pending({ email: state.pendingEmail })}
          </InlineStatus>
          <Button
            variant="secondary"
            disabled={cancelling}
            aria-label={m.account_email_cancel_label()}
            onClick={() => void cancel()}
          >
            {m.ui_cancel()}
          </Button>
        </div>
      ) : null}
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="newEmail">
          {(field) => (
            <Field
              label={m.account_email_new()}
              hint={state.emailEnabled ? undefined : m.account_email_disabled()}
              error={firstError(field.state.meta.errors)}
            >
              <Input
                name={field.name}
                type="email"
                autoComplete="email"
                spellCheck={false}
                disabled={!state.emailEnabled}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )}
        </form.Field>
        <InlineStatus tone={outcome?.tone ?? 'ok'}>
          {outcome?.text}
        </InlineStatus>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <div>
              <Button
                type="submit"
                disabled={submitting || !state.emailEnabled}
              >
                {submitting
                  ? m.account_email_submitting()
                  : m.account_email_submit()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
      {dialog}
    </Card>
  )
}

function emailChangeFailure(answer: {
  readonly error: string
  readonly retryAfterSeconds?: number
}): string {
  switch (answer.error) {
    case 'throttled': {
      const minutes = retryMinutes(answer.retryAfterSeconds ?? 60)
      return minutes === 1
        ? m.account_email_throttled_one()
        : m.account_email_throttled({ minutes })
    }
    case 'same_email':
      return m.account_email_same()
    case 'email_disabled':
      return m.account_email_disabled()
    default:
      return m.admin_failed()
  }
}
