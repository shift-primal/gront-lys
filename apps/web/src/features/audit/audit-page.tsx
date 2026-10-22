import {
  type AuditArea,
  type AuditFilter,
  auditAreas,
  isFiltered,
} from '@gront-lys/core/audit'
import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Input } from '@gront-lys/ui/input'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@gront-lys/ui/table'
import { Link, useNavigate } from '@tanstack/react-router'
import { typeLabel } from '#/features/cases/labels'
import type { AuditLine, AuditLogPage, AuditObject } from './actions'
import { auditFilterOf, auditSearchOf } from './search'
import {
  actionText,
  actorText,
  areaWords,
  auditTime,
  retentionText,
} from './words'

const linkStyle =
  'text-text underline underline-offset-2 visited:text-text break-words'

// /s/<slug>/logg (spec 0016, AC-1, AC-4): the school log, newest first, 50 a page with "Nyere" and
// "Eldre", filtered by person, area and dates. For the active faglig leder only.
export function AuditLogView({
  schoolSlug,
  page,
}: {
  readonly schoolSlug: string
  readonly page: AuditLogPage
}) {
  const filtered = isFiltered(page.filter)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.audit_title()} lead={m.audit_lead()} />
      <p>{retentionText(page.retention)}</p>
      <Filters schoolSlug={schoolSlug} page={page} />
      {page.rangeReversed ? null : page.entries.length > 0 ? (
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
      ) : filtered ? (
        <EmptyState
          heading={m.deviations_filter_empty_heading()}
          text={m.audit_filter_empty()}
          action={
            <Link
              to="/s/$schoolSlug/logg"
              params={{ schoolSlug }}
              search={{}}
              className={cn(
                buttonStyles({ variant: 'secondary' }),
                'no-underline',
              )}
            >
              {m.deviations_filter_reset()}
            </Link>
          }
        />
      ) : (
        // Rare: opening the school records an entry before this page loads.
        <p>{m.audit_empty()}</p>
      )}
      {page.newerCursor || page.olderCursor ? (
        <nav
          aria-label={m.audit_paging_label()}
          className="flex flex-wrap items-center gap-3"
        >
          {page.newerCursor ? (
            <PageLink
              schoolSlug={schoolSlug}
              filter={page.filter}
              cursor={page.newerCursor}
            >
              {m.audit_newer()}
            </PageLink>
          ) : null}
          {page.olderCursor ? (
            <PageLink
              schoolSlug={schoolSlug}
              filter={page.filter}
              cursor={page.olderCursor}
            >
              {m.audit_older()}
            </PageLink>
          ) : null}
        </nav>
      ) : null}
    </div>
  )
}

// "Nyere" and "Eldre" keep the filters and move the page.
function PageLink({
  schoolSlug,
  filter,
  cursor,
  children,
}: {
  readonly schoolSlug: string
  readonly filter: Omit<AuditFilter, 'cursor'>
  readonly cursor: string
  readonly children: string
}) {
  return (
    <Link
      to="/s/$schoolSlug/logg"
      params={{ schoolSlug }}
      search={auditSearchOf({ ...filter, cursor })}
      className={buttonStyles({ variant: 'secondary' })}
    >
      {children}
    </Link>
  )
}

// "Person", "Område", "Fra" and "Til" (AC-4). Each change is a new URL built on the URL as it is
// now, not on the page last loaded, so two quick changes in a row both hold; a change starts over
// on the first page. "Til" before "Fra" says so under "Til" and lists nothing.
function Filters({
  schoolSlug,
  page,
}: {
  readonly schoolSlug: string
  readonly page: AuditLogPage
}) {
  const navigate = useNavigate()
  const { filter } = page
  const go = (change: Partial<AuditFilter>) =>
    void navigate({
      to: '/s/$schoolSlug/logg',
      params: { schoolSlug },
      search: (current) =>
        auditSearchOf({
          ...auditFilterOf(current),
          ...change,
          cursor: undefined,
        }),
    })
  return (
    <search aria-label={m.audit_filters_label()}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={m.audit_filter_person()}>
          <Select
            name="person"
            value={filter.person ?? ''}
            onChange={(e) => go({ person: e.target.value || undefined })}
          >
            <option value="">{m.audit_filter_person_all()}</option>
            {page.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.audit_filter_area()}>
          <Select
            name="omrade"
            value={filter.area ?? ''}
            onChange={(e) =>
              go({ area: (e.target.value || undefined) as AuditArea })
            }
          >
            <option value="">{m.audit_area_all()}</option>
            {auditAreas.map((a) => (
              <option key={a} value={a}>
                {areaWords[a]()}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.audit_filter_from()}>
          <Input
            type="date"
            name="fra"
            value={filter.from ?? ''}
            onChange={(e) => go({ from: e.target.value || undefined })}
          />
        </Field>
        <Field
          label={m.audit_filter_to()}
          error={page.rangeReversed ? m.audit_range_reversed() : undefined}
        >
          <Input
            type="date"
            name="til"
            value={filter.to ?? ''}
            onChange={(e) => go({ to: e.target.value || undefined })}
          />
        </Field>
      </div>
    </search>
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
        to="/s/$schoolSlug/saker/$reference"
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
