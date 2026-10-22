import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { SectionBlock } from '@gront-lys/ui/section-block'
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
    <SectionBlock id="hendelser" title={m.account_events_title()}>
      <p className="text-text-muted">{m.account_events_lead()}</p>
      {page.events.length === 0 ? (
        <p>{m.account_events_empty()}</p>
      ) : (
        <ListRows aria-label={m.account_events_caption()}>
          {page.events.map((line) => (
            <ListRow
              key={line.id}
              title={accountEventText(line)}
              meta={
                <>
                  <time dateTime={line.at} className="tabular-nums">
                    {when.format(new Date(line.at))}
                  </time>
                  {` · ${line.ipAddress ?? m.account_events_unknown()}`}
                </>
              }
              detail={deviceText(line)}
            />
          ))}
        </ListRows>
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
    </SectionBlock>
  )
}
