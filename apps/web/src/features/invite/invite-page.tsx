import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Field } from '@gront-lys/ui/field'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { Input, PasswordInput } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel } from '@gront-lys/ui/panel'
import { useForm } from '@tanstack/react-form'
import { Link, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { signOut } from '#/features/auth/client'
import { firstError } from '#/features/auth/messages'
import type { InviteSummary } from './actions'
import {
  acceptInviteSignedIn,
  acceptInviteWithPassword,
  readInvite,
} from './server'
import { forgetToken, takeToken } from './stored-token'

type Phase =
  | { readonly kind: 'loading' }
  | { readonly kind: 'refused'; readonly text: string }
  | {
      readonly kind: 'ready'
      readonly token: string
      readonly invite: InviteSummary
    }

type Refusal = { readonly ok: false; readonly error: string }

// "Not valid" and "expired" look the same apart from their words and show no school or email
// (AC-10). Either drops the stored token; a throttle keeps it for the next try.
function refusalPhase(answer: Refusal): Phase {
  if (answer.error === 'throttled') {
    return { kind: 'refused', text: m.invite_throttled() }
  }
  forgetToken()
  return {
    kind: 'refused',
    text: answer.error === 'expired' ? m.invite_expired() : m.invite_invalid(),
  }
}

type ReadAnswer = Awaited<ReturnType<typeof readInvite>>

// Clearing the fragment is a location change, which remounts the page once; both mounts share
// the one read in flight, so a page load counts once against the per IP limit (AC-10).
let inFlight:
  | { readonly token: string; readonly answer: Promise<ReadAnswer> }
  | undefined

function readOnce(token: string): Promise<ReadAnswer> {
  if (inFlight?.token !== token) {
    const answer = readInvite({ data: { token } }).finally(() => {
      if (inFlight?.answer === answer) inFlight = undefined
    })
    inFlight = { token, answer }
  }
  return inFlight.answer
}

// /invitasjon (spec 0008, AC-10 to AC-12). The token comes from the fragment, which no server
// ever sees, waits in this tab's sessionStorage, and travels in POST bodies only. Opening the
// page reads the invite; only the button accepts it.
export function InvitePage() {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  // Opening another link in this tab changes only the fragment, which reloads nothing; read the
  // new token then too.
  const [visit, setVisit] = useState(0)

  useEffect(() => {
    const again = () => {
      if (window.location.hash) setVisit((n) => n + 1)
    }
    window.addEventListener('hashchange', again)
    return () => window.removeEventListener('hashchange', again)
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `visit` only triggers a new read.
  useEffect(() => {
    setPhase({ kind: 'loading' })
    const token = takeToken()
    if (!token) {
      setPhase(refusalPhase({ ok: false, error: 'invalid' }))
      return
    }
    let live = true
    readOnce(token)
      .then((answer) => {
        if (!live) return
        setPhase(
          answer.ok
            ? { kind: 'ready', token, invite: answer.value }
            : refusalPhase(answer),
        )
      })
      .catch(() => {
        if (live) setPhase({ kind: 'refused', text: m.sign_in_error() })
      })
    return () => {
      live = false
    }
  }, [visit])

  if (phase.kind === 'loading') {
    return <PageHeader title={m.invite_title()} lead={m.invite_loading()} />
  }
  if (phase.kind === 'refused') {
    return (
      <>
        <PageHeader title={m.invite_title()} lead={phase.text} />
        <p>
          <Link to="/">{m.not_found_home()}</Link>
        </p>
      </>
    )
  }
  const { invite, token } = phase
  if (invite.signedInAs === 'other') {
    return (
      <>
        <PageHeader
          title={m.invite_welcome({ school: invite.schoolName })}
          lead={m.invite_other_account()}
        />
        <div>
          <Button
            variant="secondary"
            onClick={() => void signOut('/logg-inn?til=/invitasjon')}
          >
            {m.sign_out()}
          </Button>
        </div>
      </>
    )
  }
  if (!invite.needsPassword) {
    // The token waits in sessionStorage while the person signs in (AC-12).
    return invite.signedInAs === 'invitee' ? (
      <AcceptSignedIn
        invite={invite}
        token={token}
        onRefused={(answer) => setPhase(refusalPhase(answer))}
      />
    ) : (
      <>
        <PageHeader title={m.invite_welcome({ school: invite.schoolName })} />
        <p>
          <Link to="/logg-inn" search={{ til: '/invitasjon' }}>
            {m.invite_sign_in_first()}
          </Link>
        </p>
      </>
    )
  }
  return (
    <SetPassword
      invite={invite}
      token={token}
      onRefused={(answer) => setPhase(refusalPhase(answer))}
    />
  )
}

// AC-12: signed in as the invited account, "Godta" accepts without touching the password.
function AcceptSignedIn({
  invite,
  token,
  onRefused,
}: {
  readonly invite: InviteSummary
  readonly token: string
  readonly onRefused: (answer: Refusal) => void
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | undefined>()

  async function accept() {
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await acceptInviteSignedIn({ data: { token } }).catch(
        () => undefined,
      )
      if (!answer) {
        setFailure(m.sign_in_error())
        return
      }
      if (!answer.ok) {
        if (answer.error === 'throttled') setFailure(m.invite_throttled())
        else if (answer.error === 'other_account') {
          setFailure(m.invite_other_account())
        } else onRefused(answer)
        return
      }
      forgetToken()
      await router.navigate({ href: `/s/${answer.value.slug}`, replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={m.invite_welcome({ school: invite.schoolName })}
        lead={m.invite_signed_in_lead({ role: inviteRoleWord(invite.role) })}
      />
      <div className="flex flex-col gap-4">
        <div>
          <Button disabled={busy} onClick={() => void accept()}>
            {busy ? m.invite_accept_busy() : m.invite_accept()}
          </Button>
        </div>
        <InlineStatus tone="danger">{failure}</InlineStatus>
      </div>
    </>
  )
}

function SetPassword({
  invite,
  token,
  onRefused,
}: {
  readonly invite: InviteSummary
  readonly token: string
  readonly onRefused: (answer: Refusal) => void
}) {
  const router = useRouter()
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
      const answer = await acceptInviteWithPassword({
        data: { token, password: value.password },
      }).catch(() => undefined)
      if (!answer) {
        setFailure(m.sign_in_error())
        return
      }
      if (!answer.ok) {
        if (answer.error === 'too_short') setFailure(m.reset_too_short())
        else if (answer.error === 'too_long') setFailure(m.reset_too_long())
        else if (answer.error === 'breached') setFailure(m.reset_breached())
        else if (answer.error === 'throttled') setFailure(m.invite_throttled())
        else onRefused(answer)
        return
      }
      forgetToken()
      if (answer.value.signedIn) {
        await router.navigate({
          href: `/s/${answer.value.slug}`,
          replace: true,
        })
        return
      }
      // The accept stands; the person signs in by hand (AC-11).
      await router.navigate({
        to: '/logg-inn',
        search: { melding: 'passord-satt' },
        state: (prev) => ({ ...prev, inviteEmail: invite.email }),
        replace: true,
      })
    },
  })

  return (
    <>
      <PageHeader
        title={m.invite_welcome({ school: invite.schoolName })}
        lead={m.invite_welcome_lead({ role: inviteRoleWord(invite.role) })}
      />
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
          <Field label={m.auth_email()} hint={m.invite_email_hint()}>
            <Input
              name="email"
              type="email"
              autoComplete="username"
              readOnly
              value={invite.email}
            />
          </Field>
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
                {submitting ? m.invite_busy() : m.invite_submit()}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </Panel>
    </>
  )
}

// The role as it reads inside "Du er invitert som …" (spec 0010, AC-8).
function inviteRoleWord(role: MemberRole): string {
  switch (role) {
    case 'faglig_leder':
      return m.invite_role_faglig_leder()
    case 'deputy_lead':
      return m.invite_role_deputy_lead()
    case 'teacher':
      return m.invite_role_teacher()
    case 'office':
      return m.invite_role_office()
  }
}
