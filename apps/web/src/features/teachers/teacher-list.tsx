import {
  type AuthorisableClassCode,
  authorisableClassCodes,
  type TeacherListSort,
  type TeacherListStatus,
  teacherListSorts,
  teacherListStatuses,
} from '@gront-lys/core/people'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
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
import { useState } from 'react'
import { roleWord } from '#/features/people/words'
import type { TeacherListRow } from './actions'
import { TeachersTabs } from './teachers-tabs'
import { day, statusWord } from './words'

const filterWords: Readonly<Record<TeacherListStatus, () => string>> = {
  current: m.teachers_filter_current,
  active: m.teachers_filter_active,
  substitute: m.teachers_filter_substitute,
  left: m.teachers_filter_left,
}

const sortWords: Readonly<Record<TeacherListSort, () => string>> = {
  name: m.teachers_sort_name,
  period: m.teachers_sort_period,
}

// The URL word for the order (spec 0030, AC-10); the name order is the default and has none.
const sorterParam = (sort: TeacherListSort | undefined) =>
  sort === 'period' ? ('regodkjenning' as const) : undefined

// /s/<slug>/laerere (spec 0013, AC-2, AC-3): the school's teachers, deputies and leader, with a
// search and a status filter kept in the URL. For the active faglig leder only.
export function TeacherListPage({
  schoolSlug,
  rows,
  page,
  pageCount,
  q,
  status,
  classCode,
  sort,
  classChoices,
  red,
}: {
  readonly schoolSlug: string
  readonly rows: readonly TeacherListRow[]
  readonly page: number
  readonly pageCount: number
  readonly q: string | undefined
  readonly status: TeacherListStatus
  readonly classCode: AuthorisableClassCode | undefined
  readonly sort: TeacherListSort
  readonly classChoices: readonly {
    readonly code: string
    readonly label: string
  }[]
  readonly red: number
}) {
  const navigate = useNavigate()
  const [typed, setTyped] = useState(q ?? '')
  const go = (search: {
    sok?: string
    status?: TeacherListStatus
    klasse?: AuthorisableClassCode
    sort?: TeacherListSort
  }) =>
    void navigate({
      to: '/s/$schoolSlug/laerere',
      params: { schoolSlug },
      search: {
        sok: search.sok || undefined,
        status: search.status === 'current' ? undefined : search.status,
        klasse: search.klasse,
        sorter: sorterParam(search.sort),
      },
    })
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.teachers_title()} lead={m.teachers_lead()} />
      <TeachersTabs schoolSlug={schoolSlug} red={red} />
      <search>
        <form
          noValidate
          className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            go({ sok: typed.trim(), status, klasse: classCode, sort })
          }}
        >
          <div className="sm:flex-1">
            <Field label={m.teachers_search()} hint={m.teachers_search_hint()}>
              <Input
                type="search"
                name="sok"
                maxLength={100}
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </Field>
          </div>
          <Field label={m.teachers_filter()}>
            <Select
              name="status"
              value={status}
              onChange={(e) =>
                go({
                  sok: q,
                  status: e.target.value as TeacherListStatus,
                  klasse: classCode,
                  sort,
                })
              }
            >
              {teacherListStatuses.map((s) => (
                <option key={s} value={s}>
                  {filterWords[s]()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={m.teachers_filter_class()}>
            <Select
              name="klasse"
              value={classCode ?? ''}
              onChange={(e) =>
                go({
                  sok: q,
                  status,
                  klasse: authorisableClassCodes.find(
                    (c) => c === e.target.value,
                  ),
                  sort,
                })
              }
            >
              <option value="">{m.teachers_filter_class_all()}</option>
              {classChoices.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={m.teachers_sort()}>
            <Select
              name="sorter"
              value={sort}
              onChange={(e) =>
                go({
                  sok: q,
                  status,
                  klasse: classCode,
                  sort: teacherListSorts.find((s) => s === e.target.value),
                })
              }
            >
              {teacherListSorts.map((s) => (
                <option key={s} value={s}>
                  {sortWords[s]()}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="secondary">
            {m.teachers_search_submit()}
          </Button>
        </form>
      </search>
      {rows.length === 0 ? (
        <EmptyState
          heading={m.teachers_empty_heading()}
          text={m.teachers_empty()}
          action={
            <Link
              to="/s/$schoolSlug/laerere"
              params={{ schoolSlug }}
              search={{}}
              className={buttonStyles({ variant: 'secondary' })}
              onClick={() => setTyped('')}
            >
              {m.teachers_empty_action()}
            </Link>
          }
        />
      ) : (
        <Table caption={m.teachers_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.teachers_col_name()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_role()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_email()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_mobile()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_status()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_teaching()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_classes()}</TableHeaderCell>
              <TableHeaderCell>{m.teachers_col_period()}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TeacherRow key={row.id} schoolSlug={schoolSlug} row={row} />
            ))}
          </TableBody>
        </Table>
      )}
      {pageCount > 1 ? (
        <Pages
          schoolSlug={schoolSlug}
          page={page}
          pageCount={pageCount}
          q={q}
          status={status}
          classCode={classCode}
          sort={sort}
        />
      ) : null}
    </div>
  )
}

// The markers for each teaching switch that is on (AC-2, AC-10).
export function teachingMarkers(row: {
  readonly tgk: boolean
  readonly tim: boolean
  readonly firstAid: boolean
  readonly firstAidMissing: boolean
}): readonly Marker[] {
  const markers: readonly (Marker | false)[] = [
    row.tgk && { text: m.teachers_marker_tgk(), warn: false },
    row.tim && { text: m.teachers_marker_tim(), warn: false },
    row.firstAid &&
      (row.firstAidMissing
        ? { text: m.teachers_marker_first_aid_missing(), warn: true }
        : { text: m.teachers_marker_first_aid(), warn: false }),
  ]
  return markers.filter((x): x is Marker => x !== false)
}

type Marker = { readonly text: string; readonly warn: boolean }

function TeacherRow({
  schoolSlug,
  row,
}: {
  readonly schoolSlug: string
  readonly row: TeacherListRow
}) {
  const status = statusWord(row.status)
  const markers = teachingMarkers(row)
  return (
    <TableRow>
      <TableCell label={m.teachers_col_name()} header>
        <Link
          to="/s/$schoolSlug/laerere/$memberId"
          params={{ schoolSlug, memberId: row.id }}
          className="font-semibold text-text underline underline-offset-2 visited:text-text"
        >
          {row.name}
        </Link>
      </TableCell>
      <TableCell label={m.teachers_col_role()}>{roleWord(row.role)}</TableCell>
      <TableCell label={m.teachers_col_email()}>
        <span className="break-all">{row.email ?? m.teachers_no_email()}</span>
      </TableCell>
      <TableCell label={m.teachers_col_mobile()}>{row.mobile ?? ''}</TableCell>
      <TableCell label={m.teachers_col_status()}>
        <Badge tone={status.tone}>{status.text}</Badge>
      </TableCell>
      <TableCell label={m.teachers_col_teaching()}>
        <span className="flex flex-wrap gap-1">
          {markers.map((marker) => (
            <Badge key={marker.text} tone={marker.warn ? 'warning' : 'neutral'}>
              {marker.text}
            </Badge>
          ))}
        </span>
      </TableCell>
      <TableCell label={m.teachers_col_classes()}>
        {[
          row.classes.join(', '),
          row.classesWaiting ? m.teachers_classes_waiting() : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </TableCell>
      <TableCell label={m.teachers_col_period()}>
        {row.periodEndsOn ? day(row.periodEndsOn) : m.teachers_period_none()}
      </TableCell>
    </TableRow>
  )
}

function Pages({
  schoolSlug,
  page,
  pageCount,
  q,
  status,
  classCode,
  sort,
}: {
  readonly schoolSlug: string
  readonly page: number
  readonly pageCount: number
  readonly q: string | undefined
  readonly status: TeacherListStatus
  readonly classCode: AuthorisableClassCode | undefined
  readonly sort: TeacherListSort
}) {
  const search = (side: number) => ({
    side,
    sok: q,
    status: status === 'current' ? undefined : status,
    klasse: classCode,
    sorter: sorterParam(sort),
  })
  return (
    <nav
      aria-label={m.admin_pages_label()}
      className="flex flex-wrap items-center gap-3"
    >
      {page > 1 ? (
        <Link
          to="/s/$schoolSlug/laerere"
          params={{ schoolSlug }}
          search={search(page - 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_previous()}
        </Link>
      ) : null}
      <span>{m.admin_page_of({ page, count: pageCount })}</span>
      {page < pageCount ? (
        <Link
          to="/s/$schoolSlug/laerere"
          params={{ schoolSlug }}
          search={search(page + 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_next()}
        </Link>
      ) : null}
    </nav>
  )
}
