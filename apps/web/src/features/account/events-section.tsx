import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link } from '@tanstack/react-router'
import { accountEventText } from './event-words'
import type { AccountEventLine, AccountEventPage } from './events'
import { browserName, osName } from './labels'

const when = new Intl.DateTimeFormat('nb-NO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Oslo',
})

function deviceText(line: AccountEventLine): string {
  if (!line.device) return m.account_events_unknown()
  return m.sessions_device_line({
    browser: browserName(line.device.browser),
    os: osName(line.device.os),
  })
}

// "Hendelser på kontoen" (spec 0016, AC-11): the account's own sign ins and security changes,
// newest first, 20 a page. "Eldre" moves the page in the URL (`hendelser`) and lands back on this
// section; the IP and browser read "Ukjent" once the nightly cleanup has cleared them.
export function EventsSection({
  page,
  paged,
}: {
  readonly page: AccountEventPage
  // True on any page but the first, which offers the way back to the newest.
  readonly paged: boolean
}) {
  return (
    <Card className="flex flex-col gap-4">
      <div id="hendelser">
        <h2 className="text-xl font-semibold">{m.account_events_title()}</h2>
        <p className="mt-1 text-text-muted">{m.account_events_lead()}</p>
      </div>
      {page.events.length === 0 ? (
        <p>{m.account_events_empty()}</p>
      ) : (
        <Table caption={m.account_events_caption()}>
          <TableHead>
            <TableRow>
              <TableHeaderCell>{m.account_events_col_time()}</TableHeaderCell>
              <TableHeaderCell>{m.account_events_col_event()}</TableHeaderCell>
              <TableHeaderCell>{m.account_events_col_ip()}</TableHeaderCell>
              <TableHeaderCell>{m.account_events_col_device()}</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {page.events.map((line) => (
              <TableRow key={line.id}>
                <TableCell label={m.account_events_col_time()} header>
                  <time dateTime={line.at} className="whitespace-nowrap">
                    {when.format(new Date(line.at))}
                  </time>
                </TableCell>
                <TableCell label={m.account_events_col_event()}>
                  {accountEventText(line)}
                </TableCell>
                <TableCell label={m.account_events_col_ip()}>
                  {line.ipAddress ?? m.account_events_unknown()}
                </TableCell>
                <TableCell label={m.account_events_col_device()}>
                  {deviceText(line)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {page.olderCursor || paged ? (
        <nav
          aria-label={m.account_events_paging_label()}
          className="flex flex-wrap items-center gap-3"
        >
          {paged ? (
            <Link
              to="/konto"
              search={{}}
              hash="hendelser"
              className={buttonStyles({ variant: 'secondary' })}
            >
              {m.account_events_newest()}
            </Link>
          ) : null}
          {page.olderCursor ? (
            <Link
              to="/konto"
              search={{ hendelser: page.olderCursor }}
              hash="hendelser"
              className={buttonStyles({ variant: 'secondary' })}
            >
              {m.account_events_older()}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </Card>
  )
}
