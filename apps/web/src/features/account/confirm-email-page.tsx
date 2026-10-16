import { m } from '@gront-lys/i18n/messages'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { inviteTokenPattern } from '#/features/invite/token-pattern'
import { confirmEmailLink } from './email-link'

type Outcome =
  | 'checking'
  | 'check_new'
  | 'changed'
  | 'invalid_link'
  | 'email_taken'
  | 'throttled'
  | 'failed'

// /bekreft-epost (spec 0014, AC-10): opens the link once. The old address's link sends the
// confirmation on to the new address; the new address's link changes the email. Nobody is
// signed in by it, and sessions stay as they were.
export function ConfirmEmailPage({
  token,
}: {
  readonly token: string | undefined
}) {
  const valid = token !== undefined && inviteTokenPattern.test(token)
  const [outcome, setOutcome] = useState<Outcome>(
    valid ? 'checking' : 'invalid_link',
  )
  const sent = useRef(false)

  useEffect(() => {
    if (!valid || !token || sent.current) return
    sent.current = true
    confirmEmailLink({ data: { token } })
      .then((answer) => {
        setOutcome(answer.ok ? answer.value.next : answer.error)
      })
      .catch(() => setOutcome('failed'))
  }, [valid, token])

  switch (outcome) {
    case 'checking':
      return (
        <>
          <PageHeader title={m.confirm_email_title()} />
          <InlineStatus tone="info">{m.confirm_email_busy()}</InlineStatus>
        </>
      )
    case 'check_new':
      return (
        <PageHeader
          title={m.confirm_email_check_new_title()}
          lead={m.confirm_email_check_new_lead()}
        />
      )
    case 'changed':
      return (
        <>
          <PageHeader
            title={m.confirm_email_changed_title()}
            lead={m.confirm_email_changed_lead()}
          />
          <p>
            <Link to="/logg-inn">{m.confirm_email_to_sign_in()}</Link>
          </p>
        </>
      )
    case 'email_taken':
      return (
        <>
          <PageHeader
            title={m.confirm_email_taken_title()}
            lead={m.confirm_email_taken_lead()}
          />
          <p>
            <Link to="/konto">{m.confirm_email_to_account()}</Link>
          </p>
        </>
      )
    case 'throttled':
      return (
        <>
          <PageHeader title={m.confirm_email_title()} />
          <InlineStatus tone="danger">{m.step_up_throttled()}</InlineStatus>
        </>
      )
    case 'failed':
      return (
        <>
          <PageHeader title={m.confirm_email_title()} />
          <InlineStatus tone="danger">{m.admin_failed()}</InlineStatus>
        </>
      )
    case 'invalid_link':
      return (
        <>
          <PageHeader
            title={m.confirm_email_invalid_title()}
            lead={m.confirm_email_invalid_lead()}
          />
          <p>
            <Link to="/konto">{m.confirm_email_to_account()}</Link>
          </p>
        </>
      )
  }
}
