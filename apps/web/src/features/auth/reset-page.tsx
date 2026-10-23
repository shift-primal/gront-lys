import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PasswordInput } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel } from '@gront-lys/ui/panel'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { resetPassword } from './client'
import { firstError } from './messages'

// /tilbakestill-passord (spec 0006, AC-8). The route has already taken the token out of the
// address bar; it lives only in this page's state. Success ends every session of the account.
export function ResetPage({ token }: { readonly token: string | undefined }) {
  const router = useRouter()
  const [expired, setExpired] = useState(!token)
  const [failure, setFailure] = useState<string | undefined>()
  const schema = useMemo(
    () =>
      z.object({
        password: z
          .string()
          .min(minPasswordLength, m.reset_too_short())
          .max(maxPasswordLength, m.reset_too_long()),
      }),
    [],
  )

  const form = useForm({
    defaultValues: { password: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      if (!token) return
      const answer = await resetPassword({ token, newPassword: value.password })
      if (answer.ok) {
        await router.navigate({
          to: '/logg-inn',
          search: { melding: 'passord-endret' },
          replace: true,
        })
        return
      }
      if (answer.code === 'INVALID_TOKEN') setExpired(true)
      else if (answer.code === 'PASSWORD_BREACHED')
        setFailure(m.reset_breached())
      else if (answer.code === 'PASSWORD_TOO_SHORT')
        setFailure(m.reset_too_short())
      else if (answer.code === 'PASSWORD_TOO_LONG')
        setFailure(m.reset_too_long())
      else setFailure(m.sign_in_error())
    },
  })

  if (expired) {
    return (
      <>
        <PageHeader title={m.reset_expired()} lead={m.reset_expired_lead()} />
        <p>
          <Link to="/glemt-passord">{m.reset_new_link()}</Link>
        </p>
      </>
    )
  }

  return (
    <>
      <PageHeader title={m.reset_title()} lead={m.reset_lead()} />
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
          <form.Field name="password">
            {(field) => (
              <Field
                label={m.auth_new_password()}
                hint={m.auth_new_password_hint()}
                error={firstError(field.state.meta.errors)}
              >
                <PasswordInput
                  name={field.name}
                  autoComplete="new-password"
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
                {submitting ? m.reset_busy() : m.reset_submit()}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </Panel>
    </>
  )
}
