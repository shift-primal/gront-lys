import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel } from '@gront-lys/ui/panel'
import { useForm } from '@tanstack/react-form'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { requestPasswordReset } from './client'
import { emailSchema, firstError, signInFailureMessage } from './messages'

// /glemt-passord (spec 0006, AC-7): any email gets the same answer, so the page never says
// whether an account exists. Only the per IP limit shows its own message.
export function ForgotPage() {
  const [sent, setSent] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()
  const schema = useMemo(() => z.object({ email: emailSchema() }), [])

  const form = useForm({
    defaultValues: { email: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await requestPasswordReset(value.email.trim())
      // No answer at all says nothing about the account, so it may show its own line.
      if (!answer.ok && (answer.status === 429 || answer.status === 0)) {
        setFailure(signInFailureMessage(answer))
        return
      }
      setSent(true)
    },
  })

  if (sent) {
    return (
      <>
        <PageHeader title={m.forgot_title()} />
        <InlineStatus tone="ok">{m.forgot_sent()}</InlineStatus>
        <p>{m.forgot_sent_lead()}</p>
        <p>
          <Link to="/logg-inn">{m.forgot_back()}</Link>
        </p>
      </>
    )
  }

  return (
    <>
      <PageHeader title={m.forgot_title()} lead={m.forgot_lead()} />
      <Panel>
        <form
          // POST, so a submit before hydration never puts a password in the address bar.
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="email">
            {(field) => (
              <Field
                label={m.auth_email()}
                error={firstError(field.state.meta.errors)}
              >
                <Input
                  name={field.name}
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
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
              <Button type="submit" disabled={submitting}>
                {submitting ? m.forgot_busy() : m.forgot_submit()}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </Panel>
      <p>
        <Link to="/logg-inn">{m.forgot_back()}</Link>
      </p>
    </>
  )
}
