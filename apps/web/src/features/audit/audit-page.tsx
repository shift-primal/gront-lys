import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { PageHeader } from '@gront-lys/ui/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link } from '@tanstack/react-router'
import { typeLabel } from '#/features/cases/labels'
import type { AuditLine, AuditLogPage, AuditObject } from './actions'
import { actionText, actorText, auditTime, retentionText } from './words'

const linkStyle =
  'text-text underline underline-offset-2 visited:text-text break-words'

// /s/<slug>/logg (spec 0016, AC-1): the school log, newest first, 50 a page with "Nyere" and
// "Eldre". For the active faglig leder only.
export function AuditLogView({
  schoolSlug,
  page,
}: {
  readonly schoolSlug: string
  readonly page: AuditLogPage
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.audit_title()} lead={m.audit_lead()} />
      <p>{retentionText(page.retention)}</p>
      {page.entries.length === 0 ? (
        // Rare: opening the school records an entry before this page loads.
        <p>{m.audit_empty()}</p>
      ) : (
        <Table caption={m.audit_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.audit_col_time()}</TableHeaderCell>
              <TableHeaderCell>{m.audit_col_actor()}</TableHeaderCell>
              <TableHeaderCell>{m.audit_col_action()}</TableHeaderCell>
              <TableHeaderCell>{m.audit_col_object()}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {page.entries.map((line) => (
              <AuditRow key={line.key} schoolSlug={schoolSlug} line={line} />
            ))}
          </TableBody>
        </Table>
      )}
      {page.newerCursor || page.olderCursor ? (
        <nav
          aria-label={m.audit_paging_label()}
          className="flex flex-wrap items-center gap-3"
        >
          {page.newerCursor ? (
            <Link
              to="/s/$schoolSlug/logg"
              params={{ schoolSlug }}
              search={{ side: page.newerCursor }}
              className={buttonStyles({ variant: 'secondary' })}
            >
              {m.audit_newer()}
            </Link>
          ) : null}
          {page.olderCursor ? (
            <Link
              to="/s/$schoolSlug/logg"
              params={{ schoolSlug }}
              search={{ side: page.olderCursor }}
              className={buttonStyles({ variant: 'secondary' })}
            >
              {m.audit_older()}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  )
}

function AuditRow({
  schoolSlug,
  line,
}: {
  readonly schoolSlug: string
  readonly line: AuditLine
}) {
  return (
    <TableRow>
      <TableCell label={m.audit_col_time()} header>
        <time dateTime={line.at} className="whitespace-nowrap">
          {auditTime(line.at)}
        </time>
      </TableCell>
      <TableCell label={m.audit_col_actor()}>{actorText(line.actor)}</TableCell>
      <TableCell label={m.audit_col_action()}>{actionText(line)}</TableCell>
      <TableCell label={m.audit_col_object()}>
        <ObjectLink schoolSlug={schoolSlug} object={line.object} />
      </TableCell>
    </TableRow>
  )
}

// The object, linked where a page exists (AC-1): a teacher card, a case, or "Skolen".
function ObjectLink({
  schoolSlug,
  object,
}: {
  readonly schoolSlug: string
  readonly object: AuditObject
}) {
  if (object.kind === 'school') {
    return (
      <Link
        to="/s/$schoolSlug/skole"
        params={{ schoolSlug }}
        className={linkStyle}
      >
        {m.audit_object_school()}
      </Link>
    )
  }
  if (object.kind === 'case') {
    return (
      <Link
        to="/s/$schoolSlug/sak/$reference"
        params={{ schoolSlug, reference: object.reference }}
        className={linkStyle}
      >
        {m.audit_object_case({
          type: typeLabel(object.type),
          number: String(object.number),
        })}
      </Link>
    )
  }
  if (!object.name) return <>{m.audit_deleted_user()}</>
  if (!object.hasCard) return <>{object.name}</>
  return (
    <Link
      to="/s/$schoolSlug/laerere/$memberId"
      params={{ schoolSlug, memberId: object.memberId }}
      className={linkStyle}
    >
      {object.name}
    </Link>
  )
}
