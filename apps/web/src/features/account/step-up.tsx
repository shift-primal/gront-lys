import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Dialog } from '@gront-lys/ui/dialog'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, PasswordInput } from '@gront-lys/ui/input'
import { useForm } from '@tanstack/react-form'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { firstError } from '#/features/auth/messages'
import { confirmStepUp } from './confirm-step-up'
import type { StepUpError } from './step-up-action'

// The answer a sensitive action gives on a session not confirmed in the last 10 minutes
// (spec 0014, AC-7).
export type StepUpRequired = {
  readonly ok: false
  readonly error: 'step_up_required'
  readonly twoFactor: boolean
}

// What `withStepUp` answers when the person closed "Bekreft at det er deg": nothing ran, and the
// caller says nothing.
export const stepUpCancelled = {
  ok: false,
  error: 'step_up_cancelled',
} as const

export type StepUpCancelled = typeof stepUpCancelled

export function isStepUpRequired(answer: unknown): answer is StepUpRequired {
  return (
    typeof answer === 'object' &&
    answer !== null &&
    'error' in answer &&
    answer.error === 'step_up_required'
  )
}

type Asking = {
  readonly twoFactor: boolean
  readonly settle: (confirmed: boolean) => void
}

// `withStepUp(call)` runs a call; on `step_up_required` it opens "Bekreft at det er deg", sends
// `confirmStepUp`, then runs the same call once more, unchanged. Render `dialog` inside the
// dialog the call starts from (Base UI nests it there), or anywhere on the page.
export function useStepUp(): {
  readonly withStepUp: <T>(
    call: () => Promise<T>,
  ) => Promise<T | StepUpCancelled>
  readonly dialog: ReactNode
} {
  const [asking, setAsking] = useState<Asking | undefined>()
  // A new key per question, so the form starts empty.
  const [key, setKey] = useState(0)

  async function withStepUp<T>(
    call: () => Promise<T>,
  ): Promise<T | StepUpCancelled> {
    const first = await call()
    if (!isStepUpRequired(first)) return first
    const confirmed = await new Promise<boolean>((settle) => {
      setKey((k) => k + 1)
      setAsking({ twoFactor: first.twoFactor, settle })
    })
    setAsking(undefined)
    return confirmed ? call() : stepUpCancelled
  }

  const dialog = (
    <StepUpDialog
      key={key}
      open={asking !== undefined}
      twoFactor={asking?.twoFactor ?? false}
      onDone={(confirmed) => asking?.settle(confirmed)}
    />
  )
  return { withStepUp, dialog }
}

function StepUpDialog({
  open,
  twoFactor,
  onDone,
}: {
  readonly open: boolean
  readonly twoFactor: boolean
  readonly onDone: (confirmed: boolean) => void
}) {
  const [failure, setFailure] = useState<string | undefined>()
  const settled = useRef(false)
  const schema = useMemo(
    () =>
      z.object({
        answer: z
          .string()
          .trim()
          .min(
            1,
            twoFactor
              ? m.two_factor_code_missing()
              : m.field_password_missing(),
          ),
      }),
    [twoFactor],
  )
  const form = useForm({
    defaultValues: { answer: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await confirmStepUp({
        data: twoFactor
          ? { code: value.answer.replace(/\s+/g, '') }
          : { password: value.answer },
      }).catch(() => undefined)
      if (answer?.ok) {
        settle(true)
        return
      }
      setFailure(stepUpFailure(answer?.error))
      form.setFieldValue('answer', '')
    },
  })

  function settle(confirmed: boolean) {
    if (settled.current) return
    settled.current = true
    onDone(confirmed)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) settle(false)
      }}
      title={m.step_up_title()}
      description={
        twoFactor ? m.step_up_lead_code() : m.step_up_lead_password()
      }
      holdsUnsavedInput
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="answer">
          {(field) => (
            <Field
              label={twoFactor ? m.step_up_code_label() : m.auth_password()}
              hint={twoFactor ? m.step_up_code_hint() : undefined}
              error={firstError(field.state.meta.errors)}
            >
              {twoFactor ? (
                <Input
                  name="code"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              ) : (
                <PasswordInput
                  name="password"
                  autoComplete="current-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              )}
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
                onClick={() => settle(false)}
              >
                {m.ui_cancel()}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? m.step_up_confirming() : m.step_up_confirm()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </Dialog>
  )
}

// A wrong answer, the session's limit, or anything else (AC-7).
export function stepUpFailure(error: StepUpError | string | undefined): string {
  switch (error) {
    case 'wrong_password':
      return m.two_factor_password_wrong()
    case 'wrong_code':
    case 'wrong_kind':
      return m.step_up_code_wrong()
    case 'throttled':
      return m.step_up_throttled()
    default:
      return m.admin_failed()
  }
}
