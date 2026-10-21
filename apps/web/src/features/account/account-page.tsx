import type { Browser, OperatingSystem } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { Dialog } from '@gront-lys/ui/dialog'
import { InlineStatus, type StatusTone } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { EmailSection, type EmailState } from './email-section'
import type { AccountEventPage } from './events'
import { EventsSection } from './events-section'
import { browserName, osName } from './labels'
import { PasswordSection } from './password-section'
import { endOtherSessions, endSession } from './sessions'

export type SessionRow = {
  readonly id: string
  readonly current: boolean
  readonly browser: Browser
  readonly os: OperatingSystem
  readonly ipAddress: string | undefined
  readonly createdAt: string
  readonly lastActiveAt: string
}

// Every time shown is in Europe/Oslo, formatted at the edge (the app is Norway only).
const when = new Intl.DateTimeFormat('nb-NO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Oslo',
})

function deviceLine(row: SessionRow): string {
  return m.sessions_device_line({
    browser: browserName(row.browser),
    os: osName(row.os),
  })
}

type Outcome = { readonly tone: StatusTone; readonly text: string }

// /konto: "Passord" and "E-post" (spec 0014, AC-9, AC-10), two factor's state with the way to
// its page (AC-5), and "Aktive økter": where the account is signed in, with a way to end any
// other session at once (spec 0006, AC-10). The current one ends through "Logg ut" in the
// account menu. Below it, "Hendelser på kontoen": the account's own sign ins and security changes
// (spec 0016, AC-11).
export function AccountPage({
  sessions,
  twoFactorOn,
  email,
  events,
  eventsPaged,
}: {
  readonly sessions: readonly SessionRow[]
  readonly twoFactorOn: boolean
  readonly email: EmailState
  readonly events: AccountEventPage
  readonly eventsPaged: boolean
}) {
  const router = useRouter()
  const [outcome, setOutcome] = useState<Outcome | undefined>()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const others = sessions.filter((s) => !s.current).length

  // A thrown call (no network) shows the retry line; `busy` always clears (issue 164).
  async function end(id: string) {
    setBusy(true)
    try {
      const result = await endSession({ data: { sessionId: id } })
      // This session ended meanwhile: say nothing, the reload goes to sign in.
      if (!result.ok && result.error !== 'unauthenticated') {
        setOutcome({ tone: 'info', text: m.sessions_gone() })
      } else if (result.ok) {
        setOutcome({ tone: 'ok', text: m.sessions_ended_one() })
      }
      await router.invalidate()
    } catch {
      setOutcome({ tone: 'danger', text: m.admin_failed() })
    } finally {
      setBusy(false)
    }
  }

  async function endOthers() {
    setBusy(true)
    try {
      const result = await endOtherSessions({ data: {} })
      setConfirming(false)
      if (!result.ok) {
        // This session ended meanwhile: the reload goes to sign in.
        await router.invalidate()
        return
      }
      const count = result.value.ended
      setOutcome({
        tone: 'ok',
        text:
          count === 0
            ? m.sessions_ended_none()
            : count === 1
              ? m.sessions_ended_one()
              : m.sessions_ended_many({ count }),
      })
      await router.invalidate()
    } catch {
      setConfirming(false)
      setOutcome({ tone: 'danger', text: m.admin_failed() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={m.account_title()} lead={m.account_lead()} />
      <PasswordSection />
      <EmailSection state={email} />
      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">{m.two_factor_title()}</h2>
          <p className="mt-1 text-text-muted">{m.two_factor_lead()}</p>
        </div>
        <p className="flex flex-wrap items-center gap-2">
          {m.account_two_factor_state()}
          <Badge tone={twoFactorOn ? 'ok' : 'neutral'}>
            {twoFactorOn
              ? m.account_two_factor_on()
              : m.account_two_factor_off()}
          </Badge>
        </p>
        <p>
          <Link to="/konto/to-trinn">
            {twoFactorOn
              ? m.account_two_factor_manage()
              : m.account_two_factor_set_up()}
          </Link>
        </p>
      </Card>
      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">{m.sessions_title()}</h2>
          <p className="mt-1 text-text-muted">{m.sessions_lead()}</p>
        </div>
        <Table caption={m.sessions_caption()}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{m.sessions_device()}</TableHeaderCell>
              <TableHeaderCell>{m.sessions_ip()}</TableHeaderCell>
              <TableHeaderCell>{m.sessions_started()}</TableHeaderCell>
              <TableHeaderCell>{m.sessions_last_active()}</TableHeaderCell>
              <TableHeaderCell>
                <span className="sr-only">{m.sessions_end()}</span>
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sessions.map((row) => (
              <TableRow key={row.id}>
                <TableCell label={m.sessions_device()} header>
                  <span className="flex flex-wrap items-center gap-2">
                    {deviceLine(row)}
                    {row.current ? (
                      <Badge tone="ok">{m.sessions_current()}</Badge>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell label={m.sessions_ip()}>
                  {row.ipAddress ?? m.sessions_unknown_ip()}
                </TableCell>
                <TableCell label={m.sessions_started()}>
                  {when.format(new Date(row.createdAt))}
                </TableCell>
                <TableCell label={m.sessions_last_active()}>
                  {when.format(new Date(row.lastActiveAt))}
                </TableCell>
                <TableCell label={m.sessions_end()}>
                  {row.current ? null : (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      aria-label={m.sessions_end_label({
                        device: deviceLine(row),
                      })}
                      onClick={() => void end(row.id)}
                    >
                      {m.sessions_end()}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <InlineStatus tone={outcome?.tone ?? 'ok'}>
          {outcome?.text}
        </InlineStatus>
        {others > 0 ? (
          <div>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              {m.sessions_end_others()}
            </Button>
          </div>
        ) : (
          <p className="text-text-muted">{m.sessions_only_this()}</p>
        )}
      </Card>
      <EventsSection page={events} paged={eventsPaged} />
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m.sessions_end_others_title()}
        description={m.sessions_end_others_text()}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              {m.ui_cancel()}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void endOthers()}
            >
              {m.sessions_end_others_confirm()}
            </Button>
          </>
        }
      />
    </>
  )
}
