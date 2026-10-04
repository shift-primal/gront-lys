import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { EmptyState } from '@gront-lys/ui/empty-state'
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
import { dateText, leaderWords, schoolStatusWord } from './words'

// /admin (spec 0008, AC-4): every school, 50 per page, ordered by name. Emails, ids, statuses
// and school fields only; the platform role never reads a person's name.
export function SchoolList({
  schools,
  page,
  pageCount,
}: {
  readonly schools: readonly AdminSchool[]
  readonly page: number
  readonly pageCount: number
}) {
  const newSchool = (
    <Link to="/admin/skoler/ny" className={buttonStyles()}>
      {m.admin_new_school()}
    </Link>
  )
  return (
    <>
      <PageHeader
        title={m.admin_title()}
        lead={m.admin_lead()}
        actions={newSchool}
      />
      {schools.length === 0 ? (
        <EmptyState
          heading={m.admin_empty()}
          text={m.admin_empty_lead()}
          action={newSchool}
        />
      ) : (
        <Table caption={m.admin_schools_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.admin_col_school()}</TableHeaderCell>
              <TableHeaderCell>{m.admin_col_slug()}</TableHeaderCell>
              <TableHeaderCell>{m.admin_col_org_number()}</TableHeaderCell>
              <TableHeaderCell>{m.admin_col_status()}</TableHeaderCell>
              <TableHeaderCell>{m.admin_col_dpa()}</TableHeaderCell>
              <TableHeaderCell>{m.admin_col_leader()}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {schools.map((school) => (
              <SchoolRow key={school.id} school={school} />
            ))}
          </TableBody>
        </Table>
      )}
      {pageCount > 1 ? <Pages page={page} pageCount={pageCount} /> : null}
    </>
  )
}

function SchoolRow({ school }: { readonly school: AdminSchool }) {
  const status = schoolStatusWord(school.status)
  const leader = leaderWords(school.leader)
  return (
    <TableRow>
      <TableCell label={m.admin_col_school()} header>
        <Link
          to="/admin/skoler/$schoolId"
          params={{ schoolId: school.id }}
          className="font-semibold"
        >
          {school.displayName}
        </Link>
      </TableCell>
      <TableCell label={m.admin_col_slug()}>{school.slug}</TableCell>
      <TableCell label={m.admin_col_org_number()}>{school.orgNumber}</TableCell>
      <TableCell label={m.admin_col_status()}>
        <Badge tone={status.tone}>{status.text}</Badge>
      </TableCell>
      <TableCell label={m.admin_col_dpa()}>
        {school.dpa ? (
          dateText(school.dpa.signedOn)
        ) : (
          <Badge tone="warning">{m.admin_dpa_missing()}</Badge>
        )}
      </TableCell>
      <TableCell label={m.admin_col_leader()}>
        <LeaderLine words={leader} />
      </TableCell>
    </TableRow>
  )
}

export function LeaderLine({
  words,
}: {
  readonly words: ReturnType<typeof leaderWords>
}) {
  return (
    <span className="flex flex-col">
      <span>{words.label}</span>
      {words.email ? (
        <span className="break-all text-sm text-text-muted">{words.email}</span>
      ) : null}
      {words.detail ? (
        <span className="text-sm text-text-muted">{words.detail}</span>
      ) : null}
      {words.emailStatus ? (
        <span className="text-sm text-text-muted">{words.emailStatus}</span>
      ) : null}
    </span>
  )
}

function Pages({
  page,
  pageCount,
}: {
  readonly page: number
  readonly pageCount: number
}) {
  return (
    <nav
      aria-label={m.admin_pages_label()}
      className="flex flex-wrap items-center gap-3"
    >
      {page > 1 ? (
        <Link
          to="/admin"
          search={{ side: page - 1 }}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_previous()}
        </Link>
      ) : null}
      <span>{m.admin_page_of({ page, count: pageCount })}</span>
      {page < pageCount ? (
        <Link
          to="/admin"
          search={{ side: page + 1 }}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_next()}
        </Link>
      ) : null}
    </nav>
  )
}
