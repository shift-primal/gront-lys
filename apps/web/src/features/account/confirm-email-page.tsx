import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { inviteTokenPattern } from '#/features/invite/token-pattern'
import { MAIN_ID } from '#/features/shell/skip-link'
import { confirmEmailLink } from './email-link'

type Outcome =
  | 'ready'
  | 'checking'
  | 'check_new'
  | 'changed'
  | 'invalid_link'
  | 'email_taken'
  | 'throttled'
  | 'failed'

// /bekreft-epost (spec 0014, AC-10): spends the link once, on "Bekreft ny e-post". The old
// address's link sends the confirmation on to the new address; the new address's link changes
// the email. Nobody is signed in by it, and sessions stay as they were. Nothing is spent on page
// load, so a mail scanner that opens the link and runs its scripts spends nothing (issue 125).
export function ConfirmEmailPage({
  token,
}: {
  readonly token: string | undefined
}) {
  const valid = token !== undefined && inviteTokenPattern.test(token)
  const [outcome, setOutcome] = useState<Outcome>(
    valid ? 'ready' : 'invalid_link',
  )

  const confirm = () => {
    if (!token || outcome !== 'ready') return
    setOutcome('checking')
    confirmEmailLink({ data: { token } })
      .then((answer) => {
        setOutcome(answer.ok ? answer.value.next : answer.error)
      })
      .catch(() => setOutcome('failed'))
  }

  // The button is gone once the link is spent, so focus goes to `main`, named by the new heading.
  const spent = outcome !== 'ready' && outcome !== 'checking'
  useEffect(() => {
    if (spent && valid) document.getElementById(MAIN_ID)?.focus()
  }, [spent, valid])

  switch (outcome) {
    case 'ready':
    case 'checking':
      return (
        <>
          <PageHeader
            title={m.confirm_email_title()}
            lead={m.confirm_email_ready_lead()}
          />
          <div>
            <Button disabled={outcome === 'checking'} onClick={confirm}>
              {outcome === 'checking'
                ? m.confirm_email_busy()
                : m.confirm_email_confirm()}
            </Button>
          </div>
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
