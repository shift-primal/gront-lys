import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel } from '@gront-lys/ui/panel'
import { useForm } from '@tanstack/react-form'
import { useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { type AuthAnswer, verifyBackupCode, verifyTotp } from './client'
import { codeFailureMessage, firstError } from './messages'

type Kind = 'app' | 'recovery'

// The sign in code step (spec 0014, AC-3): the six digit code from the app, or a recovery code
// instead. A correct one makes the session; an expired step, or five wrong codes, sends the
// person back to the password with `onRestart`. "Husk denne nettleseren" (unticked) lets this
// browser skip the code for 30 days (AC-6).
export function CodeStep({
  onSignedIn,
  onRestart,
}: {
  readonly onSignedIn: () => Promise<void>
  readonly onRestart: (message: string | undefined) => void
}) {
  const [kind, setKind] = useState<Kind>('app')
  const [failure, setFailure] = useState<string | undefined>()
  const [trustDevice, setTrustDevice] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const schema = useMemo(
    () =>
      z.object({ code: z.string().trim().min(1, m.two_factor_code_missing()) }),
    [],
  )

  const form = useForm({
    defaultValues: { code: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const code = value.code.replace(/\s+/g, '')
      const answer: AuthAnswer =
        kind === 'app'
          ? await verifyTotp({ code, trustDevice })
          : await verifyBackupCode({ code, trustDevice })
      if (answer.ok) {
        await onSignedIn()
        return
      }
      const said = codeFailureMessage(answer, kind)
      if (said.restart) {
        onRestart(said.text)
        return
      }
      setFailure(said.text)
      form.setFieldValue('code', '')
      input.current?.focus()
    },
  })

  // The step opens with the focus in the code field, and the switch to a recovery code puts it
  // back there, so a keyboard or screen reader user lands where they type.
  useEffect(() => {
    input.current?.focus()
  }, [])

  function switchKind() {
    setFailure(undefined)
    form.reset()
    setKind(kind === 'app' ? 'recovery' : 'app')
    input.current?.focus()
  }

  return (
    <>
      <PageHeader
        title={
          kind === 'app'
            ? m.two_factor_sign_in_title()
            : m.two_factor_recovery_title()
        }
        lead={
          kind === 'app'
            ? m.two_factor_sign_in_lead()
            : m.two_factor_recovery_lead()
        }
      />
      <Panel>
        <form
          method="post"
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="code">
            {(field) => (
              <Field
                label={
                  kind === 'app'
                    ? m.two_factor_code_label()
                    : m.two_factor_recovery_label()
                }
                hint={kind === 'app' ? m.two_factor_code_hint() : undefined}
                error={firstError(field.state.meta.errors)}
              >
                <Input
                  ref={input}
                  name={field.name}
                  inputMode={kind === 'app' ? 'numeric' : 'text'}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )}
          </form.Field>
          <Field
            label={m.two_factor_trust_browser()}
            hint={m.two_factor_trust_browser_hint()}
            layout="inline"
          >
            <Checkbox
              name="trustDevice"
              checked={trustDevice}
              onChange={(e) => setTrustDevice(e.currentTarget.checked)}
            />
          </Field>
          <InlineStatus tone="danger">{failure}</InlineStatus>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? m.two_factor_code_busy()
                  : m.two_factor_code_submit()}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </Panel>
      <div className="flex flex-col items-start gap-2">
        <Button variant="ghost" onClick={switchKind}>
          {kind === 'app'
            ? m.two_factor_use_recovery()
            : m.two_factor_use_app()}
        </Button>
        <Button variant="ghost" onClick={() => onRestart(undefined)}>
          {m.two_factor_start_over()}
        </Button>
      </div>
    </>
  )
}
