import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, PasswordInput } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel } from '@gront-lys/ui/panel'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { signInWithEmail } from './client'
import { CodeStep } from './code-step'
import {
  emailSchema,
  firstError,
  signInFailureMessage,
  signInNotice,
} from './messages'

// /logg-inn (spec 0006, AC-1, AC-2, AC-3, AC-16). On success the browser holds only the
// httpOnly cookie, and the page goes to the safe `til` path or to the landing target. An account
// with two factor gets the code step on the same page first (spec 0014, AC-3).
export function SignInPage({
  til,
  melding,
  email = '',
}: {
  readonly til: string | undefined
  readonly melding: string | undefined
  // Filled in after an invite accept whose own sign in failed (spec 0008, AC-11).
  readonly email?: string
}) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const [codeStep, setCodeStep] = useState(false)
  const notice = signInNotice(melding)
  const schema = useMemo(
    () =>
      z.object({
        email: emailSchema(),
        password: z.string().min(1, m.field_password_missing()),
      }),
    [],
  )

  const form = useForm({
    defaultValues: { email, password: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const answer = await signInWithEmail({
        email: value.email.trim(),
        password: value.password,
      })
      if (!answer.ok) {
        setFailure(signInFailureMessage(answer))
        return
      }
      if (answer.codeStep) {
        setCodeStep(true)
        return
      }
      await land()
    },
  })

  async function land() {
    await router.navigate({ href: til ?? '/', replace: true })
  }

  if (codeStep) {
    return (
      <CodeStep
        onSignedIn={land}
        onRestart={(message) => {
          form.setFieldValue('password', '')
          setFailure(message)
          setCodeStep(false)
        }}
      />
    )
  }

  return (
    <>
      <PageHeader title={m.sign_in_title()} lead={m.sign_in_lead()} />
      {notice ? <InlineStatus tone="ok">{notice}</InlineStatus> : null}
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
              <Button type="submit" disabled={submitting}>
                {submitting ? m.sign_in_busy() : m.sign_in_submit()}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </Panel>
      <p>
        <Link to="/glemt-passord">{m.sign_in_forgot()}</Link>
      </p>
    </>
  )
}
