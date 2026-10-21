import {
  type CaseListStatus,
  caseListStatuses,
  type TeaListFilters,
  type TeaListRow,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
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
import { useEffect, useState } from 'react'
import { caseBadgeWord } from '#/features/cases/case-words'
import {
  categoryLabel,
  dayText,
  stepLabel,
  teaTimingLabels,
} from '#/features/cases/labels'
import {
  nameText,
  stageTones,
  statusFilterWords,
} from '#/features/cases/list-words'
import type { TeaList } from './list-actions'
import { teaListFiltersOf, teaListSearchOf } from './list-words'
import { listTeaDeviations } from './server'

// Rows "Vis flere" added to the first page. Kept with the page they belong to, so a reload of the
// first page (a new filter, or the same one again) starts over.
type More = {
  readonly from: TeaList
  readonly rows: readonly TeaListRow[]
  readonly next: number | undefined
}

// The chip kinds that count days (spec 0021, AC-5); any other open badge reads as the date.
const chipKinds = new Set(['due', 'overdue', 'backfill'])

// /s/<slug>/tea-avvik (spec 0021, AC-10): every TEA deviation the viewer may see, newest first,
// with the filters above. The report columns are empty on a row where the viewer does not read the
// report; the elevnummer shows only in its own column, never in a title, a link or the URL. At
// 390px each row is a card.
export function TeaListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: TeaList
}) {
  const [more, setMore] = useState<More | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string | undefined>(undefined)
  const current = more?.from === list ? more : undefined
  const rows = current ? [...list.rows, ...current.rows] : list.rows
  const next = current ? current.next : list.next

  // After "Vis flere", focus moves to the first new row, so keyboard and screen reader users
  // carry on where the list grew.
  useEffect(() => {
    if (!focusRef) return
    document.getElementById(rowLinkId(focusRef))?.focus()
    setFocusRef(undefined)
  }, [focusRef])

  const showMore = async () => {
    if (next === undefined) return
    setLoading(true)
    setFailed(false)
    try {
      const answer = await listTeaDeviations({
        data: { slug: schoolSlug, ...list.filters, after: next },
      })
      if (!answer.ok) {
        setFailed(true)
        return
      }
      setMore({
        from: list,
        rows: [...(current?.rows ?? []), ...answer.value.rows],
        next: answer.value.next,
      })
      setFocusRef(answer.value.rows[0]?.reference)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  // Every role reports a TEA deviation (AC-2).
  const report = (variant: 'primary' | 'secondary') => (
    <Link
      to="/s/$schoolSlug/tea-avvik/ny"
      params={{ schoolSlug }}
      className={cn(buttonStyles({ variant }), 'no-underline')}
    >
      <Icon icon={Plus} />
      {m.tea_report_new()}
    </Link>
  )

  // No TEA deviation the viewer may see at all: nothing to filter.
  if (rows.length === 0 && list.anyVisible === false) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.tea_list_title()} lead={m.tea_list_lead()} />
        <EmptyState
          heading={m.tea_list_empty_heading()}
          text={m.tea_list_empty()}
          action={report('primary')}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.tea_list_title()}
        lead={m.tea_list_lead()}
        actions={report('secondary')}
      />
      <Filters schoolSlug={schoolSlug} list={list} />
      {rows.length === 0 ? (
        <EmptyState
          heading={m.deviations_filter_empty_heading()}
          text={m.tea_list_filter_empty()}
          action={
            <Link
              to="/s/$schoolSlug/tea-avvik"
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
        <Table caption={m.tea_list_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.deviations_col_reference()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_list_col_student()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_list_col_teacher()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_class()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_list_col_found()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_list_col_error()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_status()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_list_col_due()}</TableHeaderCell>
              <TableHeaderCell>{m.tea_timing_report()}</TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <Row
                key={row.reference}
                schoolSlug={schoolSlug}
                row={row}
                today={list.today}
              />
            ))}
          </TableBody>
        </Table>
      )}
      {next === undefined ? null : (
        <div className="flex flex-col items-start gap-3">
          <Button
            variant="secondary"
            disabled={loading}
            onClick={() => void showMore()}
          >
            {m.list_show_more()}
          </Button>
          <InlineStatus tone="danger">
            {failed ? m.tea_list_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `tea-${reference}`
}

function Row({
  schoolSlug,
  row,
  today,
}: {
  readonly schoolSlug: string
  readonly row: TeaListRow
  readonly today: string
}) {
  const withYear = (day: string) => day.slice(0, 4) !== today.slice(0, 4)
  const report = row.report
  return (
    <TableRow>
      <TableCell label={m.deviations_col_reference()} header>
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/sak/$reference"
          params={{ schoolSlug, reference: row.reference }}
          className="font-semibold whitespace-nowrap text-text underline underline-offset-2 visited:text-text"
        >
          {row.reference}
        </Link>
      </TableCell>
      {/* A masked row has no elevnummer: no label with nothing after it on the phone card. */}
      <TableCell
        label={m.tea_list_col_student()}
        wideOnly={report?.studentReference === undefined}
      >
        {report?.studentReference ?? ''}
      </TableCell>
      <TableCell label={m.tea_list_col_teacher()} wideOnly>
        {report
          ? report.teacher
            ? nameText(report.teacher.name)
            : m.tea_not_given()
          : ''}
      </TableCell>
      <TableCell label={m.deviations_col_class()} wideOnly>
        {row.classLabel ?? m.deviations_class_none()}
      </TableCell>
      <TableCell label={m.tea_list_col_found()} wideOnly>
        {report?.foundOn
          ? dayText(report.foundOn, withYear(report.foundOn))
          : ''}
      </TableCell>
      <TableCell label={m.tea_list_col_error()}>
        {categoryLabel('tea_deviation', row.category)}
      </TableCell>
      <TableCell label={m.deviations_col_status()}>
        <Badge tone={stageTones[row.stage]}>
          {stepLabel('tea_deviation', row.step)}
        </Badge>
      </TableCell>
      <TableCell label={m.tea_list_col_due()}>
        <DueCell row={row} withYear={withYear} />
      </TableCell>
      <TableCell
        label={m.tea_timing_report()}
        wideOnly={row.reported === undefined}
      >
        {row.reported ? teaTimingLabels[row.reported]() : ''}
      </TableCell>
    </TableRow>
  )
}

// "Frist" (AC-5): the chip while open, the date for a deadline further off, nothing once closed or
// cancelled, and "Ingen frist" for an open case without one.
function DueCell({
  row,
  withYear,
}: {
  readonly row: TeaListRow
  readonly withYear: (day: string) => boolean
}) {
  if (row.stage === 'closed' || row.stage === 'cancelled') return null
  if (row.chip && chipKinds.has(row.chip.kind)) {
    return (
      <Badge tone={row.chip.tone}>
        {caseBadgeWord(row.chip, 'tea_deviation')}
      </Badge>
    )
  }
  return row.dueOn
    ? dayText(row.dueOn, withYear(row.dueOn))
    : m.follow_ups_due_none()
}

const leaderFiltersOff = {
  teacher: undefined,
  foundFrom: undefined,
  foundThrough: undefined,
} as const

// "Status" and "Hva er feil" for everyone, and for leaders "Lærer", "Oppdaget fra" and "til"
// (AC-10). Each change is a new URL, a default left out of it, built on the URL as it is now, not
// on the rows last loaded, so two quick changes in a row both hold. The teachers are offered only
// to leaders; for anyone else the server drops those filters, and so does the next URL.
function Filters({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: TeaList
}) {
  const navigate = useNavigate()
  const { filters } = list
  const go = (change: Partial<TeaListFilters>) =>
    void navigate({
      to: '/s/$schoolSlug/tea-avvik',
      params: { schoolSlug },
      search: (current) =>
        teaListSearchOf({
          ...teaListFiltersOf(current),
          ...(list.leads ? {} : leaderFiltersOff),
          ...change,
        }),
    })
  return (
    <search className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label={m.deviations_filter_status()}>
        <Select
          name="status"
          value={filters.status}
          onChange={(e) => go({ status: e.target.value as CaseListStatus })}
        >
          {caseListStatuses.map((s) => (
            <option key={s} value={s}>
              {statusFilterWords[s]()}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.tea_list_filter_error()}>
        <Select
          name="category"
          value={filters.category ?? ''}
          onChange={(e) =>
            go({
              category: (e.target.value ||
                undefined) as TeaListFilters['category'],
            })
          }
        >
          <option value="">{m.tea_list_error_all()}</option>
          {list.categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabel('tea_deviation', c)}
            </option>
          ))}
        </Select>
      </Field>
      {list.leads ? (
        <>
          <Field label={m.tea_list_filter_teacher()}>
            <Select
              name="laerer"
              value={filters.teacher ?? ''}
              onChange={(e) => go({ teacher: e.target.value || undefined })}
            >
              <option value="">{m.tea_list_teacher_all()}</option>
              {(list.teachers ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={m.tea_list_filter_found_from()}>
            <Input
              type="date"
              name="oppdaget_fra"
              max={list.today}
              value={filters.foundFrom ?? ''}
              onChange={(e) => go({ foundFrom: e.target.value || undefined })}
            />
          </Field>
          <Field label={m.tea_list_filter_found_through()}>
            <Input
              type="date"
              name="oppdaget_til"
              max={list.today}
              value={filters.foundThrough ?? ''}
              onChange={(e) =>
                go({ foundThrough: e.target.value || undefined })
              }
            />
          </Field>
        </>
      ) : null}
    </search>
  )
}
