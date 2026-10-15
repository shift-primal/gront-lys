import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, PasswordInput } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { QrCode } from '@gront-lys/ui/qr-code'
import { toast } from '@gront-lys/ui/toast'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { z } from 'zod'
import {
  enableTwoFactor,
  type TwoFactorSetup,
  verifyTotp,
} from '#/features/auth/client'
import {
  codeFailureMessage,
  firstError,
  setupFailureMessage,
} from '#/features/auth/messages'

export type TwoFactorState = {
  readonly enabled: boolean
  readonly required: boolean
  readonly unusedCodes: number | undefined
}

// /konto/to-trinn (spec 0014, AC-1, AC-2, AC-4): the password, then the QR code with its key as
// text and the first code, then the ten recovery codes once. Leaving before the code leaves two
// factor off. An account whose roles require it sees why it is here.
export function TwoFactorPage({ state }: { readonly state: TwoFactorState }) {
  const [setup, setSetup] = useState<TwoFactorSetup | undefined>()
  const [codes, setCodes] = useState<readonly string[] | undefined>()

  if (codes) return <RecoveryCodes codes={codes} />
  if (state.enabled) return <TurnedOn unusedCodes={state.unusedCodes} />
  return (
    <>
      <PageHeader title={m.two_factor_title()} lead={m.two_factor_lead()} />
      {state.required ? (
        <InlineStatus tone="warning">{m.two_factor_required()}</InlineStatus>
      ) : null}
      {setup ? (
        <ScanStep
          setup={setup}
          onTurnedOn={() => setCodes(setup.backupCodes)}
        />
      ) : (
        <PasswordStep onStarted={setSetup} />
      )}
    </>
  )
}

function TurnedOn({
  unusedCodes,
}: {
  readonly unusedCodes: number | undefined
}) {
  return (
    <>
      <PageHeader title={m.two_factor_title()} lead={m.two_factor_lead()} />
      <InlineStatus tone="ok">{m.two_factor_state_on()}</InlineStatus>
      {unusedCodes === undefined ? null : <p>{unusedCodesText(unusedCodes)}</p>}
      <p>
        <Link to="/konto">{m.account_back()}</Link>
      </p>
    </>
  )
}

function unusedCodesText(count: number): string {
  if (count === 0) return m.two_factor_unused_codes_none()
  if (count === 1) return m.two_factor_unused_codes_one()
  return m.two_factor_unused_codes({ count })
}

function PasswordStep({
  onStarted,
}: {
  readonly onStarted: (setup: TwoFactorSetup) => void
}) {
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
      const answer = await enableTwoFactor(value.password)
      if (!answer.ok) {
        setFailure(setupFailureMessage(answer))
        return
      }
      onStarted({ totpURI: answer.totpURI, backupCodes: answer.backupCodes })
    },
  })

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{m.two_factor_step_password()}</h2>
      <p>{m.two_factor_step_password_lead()}</p>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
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
            <div>
              <Button type="submit" disabled={submitting}>
                {submitting ? m.two_factor_starting() : m.two_factor_start()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </Card>
  )
}

// The key in the `otpauth://` link is base32; groups of four are easier to type by hand.
export function secretOf(totpURI: string): string {
  const secret = new URL(totpURI).searchParams.get('secret') ?? ''
  return (secret.match(/.{1,4}/g) ?? []).join(' ')
}

function ScanStep({
  setup,
  onTurnedOn,
}: {
  readonly setup: TwoFactorSetup
  readonly onTurnedOn: () => void
}) {
  const [failure, setFailure] = useState<string | undefined>()
  const heading = useRef<HTMLHeadingElement>(null)
  const modules = useMemo(
    () => encode(setup.totpURI, { ecc: 'M', border: 2 }).data,
    [setup.totpURI],
  )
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
      const answer = await verifyTotp({ code: value.code.replace(/\s+/g, '') })
      if (answer.ok) {
        onTurnedOn()
        return
      }
      // A wrong code keeps the same key, so the person can try again (AC-1).
      setFailure(codeFailureMessage(answer, 'app').text)
      form.setFieldValue('code', '')
    },
  })

  // The password step is gone; the focus moves to the new step's heading.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <Card className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">
        {m.two_factor_step_scan()}
      </h2>
      <p>{m.two_factor_step_scan_lead()}</p>
      <div className="flex flex-wrap items-center gap-4">
        <QrCode modules={modules} label={m.two_factor_qr_label()} />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm text-text-muted">
            {m.two_factor_secret_label()}
          </p>
          <p className="font-semibold break-all tabular-nums">
            {secretOf(setup.totpURI)}
          </p>
        </div>
      </div>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="code">
          {(field) => (
            <Field
              label={m.two_factor_step_code()}
              hint={m.two_factor_code_hint()}
              error={firstError(field.state.meta.errors)}
            >
              <Input
                name={field.name}
                inputMode="numeric"
                autoComplete="one-time-code"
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
            <div>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? m.two_factor_turning_on()
                  : m.two_factor_turn_on()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </Card>
  )
}

// The ten recovery codes, shown once (AC-2): copy, download, and a tick before moving on.
function RecoveryCodes({ codes }: { readonly codes: readonly string[] }) {
  const router = useRouter()
  const [saved, setSaved] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  function download() {
    const date = new Intl.DateTimeFormat('nb-NO', { dateStyle: 'long' }).format(
      new Date(),
    )
    const text = [
      m.two_factor_codes_file_heading({ date }),
      '',
      ...codes,
      '',
    ].join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = m.two_factor_codes_file_name()
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <PageHeader title={m.two_factor_title()} />
      <InlineStatus tone="ok">{m.two_factor_state_on()}</InlineStatus>
      <Card className="flex flex-col gap-4">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">
          {m.two_factor_codes_title()}
        </h2>
        <p>{m.two_factor_codes_lead()}</p>
        <ul
          aria-label={m.two_factor_codes_list()}
          className="grid grid-cols-2 gap-2 font-semibold tabular-nums"
        >
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <InlineStatus tone="danger">
          {copyFailed ? m.two_factor_codes_copy_failed() : undefined}
        </InlineStatus>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              navigator.clipboard
                .writeText(codes.join('\n'))
                .then(() => {
                  setCopyFailed(false)
                  toast({ title: m.two_factor_codes_copied() })
                })
                .catch(() => setCopyFailed(true))
            }}
          >
            {m.two_factor_codes_copy()}
          </Button>
          <Button variant="secondary" onClick={download}>
            {m.two_factor_codes_download()}
          </Button>
        </div>
        <Field label={m.two_factor_codes_saved()} layout="inline">
          <Checkbox
            checked={saved}
            onChange={(e) => setSaved(e.currentTarget.checked)}
          />
        </Field>
        <div>
          <Button
            disabled={!saved}
            onClick={() => void router.navigate({ href: '/', replace: true })}
          >
            {m.two_factor_codes_done()}
          </Button>
        </div>
      </Card>
    </>
  )
}
