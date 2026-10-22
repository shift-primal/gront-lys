import type { AdminSchool } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { buttonStyles } from '@gront-lys/ui/button'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { leaderWords, schoolStatusWord } from './words'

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
        <ListRows aria-label={m.admin_schools_caption()}>
          {schools.map((school) => (
            <SchoolRow key={school.id} school={school} />
          ))}
        </ListRows>
      )}
      {pageCount > 1 ? <Pages page={page} pageCount={pageCount} /> : null}
    </>
  )
}

// One school as a row (spec 0032, AC-11): the name, its address and org number, the leader's
// state, and on the right the status, with the missing agreement under it.
function SchoolRow({ school }: { readonly school: AdminSchool }) {
  const status = schoolStatusWord(school.status)
  return (
    <ListRow
      render={
        <Link to="/admin/skoler/$schoolId" params={{ schoolId: school.id }} />
      }
      title={school.displayName}
      meta={`${school.slug} · ${school.orgNumber}`}
      detail={leaderRowText(school.leader)}
      trail={
        <span className="flex flex-col items-end gap-1">
          <Badge tone={status.tone}>{status.text}</Badge>
          {school.dpa ? null : (
            <Badge tone="warning">{m.admin_dpa_missing()}</Badge>
          )}
        </span>
      }
    />
  )
}

// The leader's state on one wrapping line, named, since the row has no column heading.
function leaderRowText(leader: AdminSchool['leader']): string {
  const words = leaderWords(leader)
  if (leader.kind === 'none') return words.label
  return [
    `${m.admin_col_leader()}: ${words.label}`,
    words.email,
    words.detail,
    words.emailStatus,
  ]
    .filter(Boolean)
    .join(' · ')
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
