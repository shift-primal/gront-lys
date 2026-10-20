import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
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

  // A failed or throttled try spends nothing, so the button stays for another.
  const retryable = outcome === 'failed' || outcome === 'throttled'
  const confirm = () => {
    if (!token || (outcome !== 'ready' && !retryable)) return
    setOutcome('checking')
    confirmEmailLink({ data: { token } })
      .then((answer) => {
        setOutcome(answer.ok ? answer.value.next : answer.error)
      })
      .catch(() => setOutcome('failed'))
  }

  // The button is gone once the link is spent, so focus goes to `main`, named by the new heading;
  // after a failed try it goes back to the button, enabled again.
  const button = useRef<HTMLButtonElement>(null)
  const spent = outcome !== 'ready' && outcome !== 'checking' && !retryable
  useEffect(() => {
    if (spent && valid) document.getElementById(MAIN_ID)?.focus()
    if (retryable) button.current?.focus()
  }, [spent, valid, retryable])

  switch (outcome) {
    case 'ready':
    case 'checking':
    case 'failed':
    case 'throttled':
      return (
        <>
          <PageHeader
            title={m.confirm_email_title()}
            lead={m.confirm_email_ready_lead()}
          />
          <div>
            <Button
              ref={button}
              disabled={outcome === 'checking'}
              onClick={confirm}
            >
              {outcome === 'checking'
                ? m.confirm_email_busy()
                : m.confirm_email_confirm()}
            </Button>
          </div>
          {/* Always in the page, so a refusal is announced when it appears. */}
          <InlineStatus tone="danger">
            {outcome === 'throttled'
              ? m.step_up_throttled()
              : outcome === 'failed'
                ? m.admin_failed()
                : undefined}
          </InlineStatus>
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
