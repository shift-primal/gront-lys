import {
  type CaseListFilters,
  type CaseListRow,
  type CaseListSeverity,
  caseListNone,
  caseListSeverities,
  caseListStatuses,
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
import { ToggleChip } from '@gront-lys/ui/toggle-chip'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { categoryLabel, dayText, severityLabel, stepLabel } from './labels'
import type { DeviationList } from './list-actions'
import {
  ageText,
  nameText,
  searchOf,
  severityFilterWord,
  stageTones,
  statusFilterWords,
} from './list-words'
import { listDeviations } from './server'

// Rows "Vis flere" added to the first page. Kept with the page they belong to, so a reload of
// the first page (a new filter, or the same one again) starts over.
type More = {
  readonly from: DeviationList
  readonly rows: readonly CaseListRow[]
  readonly next: number | undefined
}

// /s/<slug>/avvik (spec 0018, AC-13 to AC-16): every deviation the viewer may see, newest
// first, with the filters above. Spine columns only; "Meldt av" only where core says so.
export function DeviationListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: DeviationList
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
      const answer = await listDeviations({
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

  const report = (variant: 'primary' | 'secondary') => (
    <Link
      to="/s/$schoolSlug/meld-avvik"
      params={{ schoolSlug }}
      className={cn(buttonStyles({ variant }), 'no-underline')}
    >
      <Icon icon={Plus} />
      {m.nav_report()}
    </Link>
  )

  // No deviation the viewer may see at all: nothing to filter (AC-14).
  if (rows.length === 0 && list.anyVisible === false) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.deviations_title()} lead={m.deviations_lead()} />
        <EmptyState
          heading={m.deviations_empty_heading()}
          text={m.deviations_empty()}
          action={report('primary')}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.deviations_title()}
        lead={m.deviations_lead()}
        actions={report('secondary')}
      />
      <Filters schoolSlug={schoolSlug} list={list} />
      {rows.length === 0 ? (
        <EmptyState
          heading={m.deviations_filter_empty_heading()}
          text={m.deviations_filter_empty()}
          action={
            <Link
              to="/s/$schoolSlug/avvik"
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
        <Table caption={m.deviations_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.deviations_col_reference()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_created()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_category()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_class()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_title()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_severity()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_status()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_owner()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_age()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_reporter()}</TableHeaderCell>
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
            {m.deviations_more()}
          </Button>
          <InlineStatus tone="danger">
            {failed ? m.deviations_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `avvik-${reference}`
}

function Row({
  schoolSlug,
  row,
  today,
}: {
  readonly schoolSlug: string
  readonly row: CaseListRow
  readonly today: string
}) {
  const withYear = row.createdOn.slice(0, 4) !== today.slice(0, 4)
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
      <TableCell label={m.deviations_col_created()} wideOnly>
        {dayText(row.createdOn, withYear)}
      </TableCell>
      <TableCell label={m.deviations_col_category()} wideOnly>
        {categoryLabel(row.type, row.category)}
      </TableCell>
      <TableCell label={m.deviations_col_class()} wideOnly>
        {row.classLabel ?? m.deviations_class_none()}
      </TableCell>
      <TableCell label={m.deviations_col_title()}>
        <span className="break-words">{row.title}</span>
      </TableCell>
      <TableCell label={m.deviations_col_severity()}>
        {severityLabel(row.severity)}
      </TableCell>
      <TableCell label={m.deviations_col_status()}>
        <Badge tone={stageTones[row.stage]}>
          {stepLabel(row.type, row.step)}
        </Badge>
      </TableCell>
      <TableCell label={m.deviations_col_owner()}>
        {nameText(row.ownerName)}
      </TableCell>
      <TableCell label={m.deviations_col_age()} wideOnly>
        {row.ageDays === undefined ? '' : ageText(row.ageDays)}
      </TableCell>
      <TableCell label={m.deviations_col_reporter()} wideOnly>
        {row.reporter ? nameText(row.reporter.name) : ''}
      </TableCell>
    </TableRow>
  )
}

// The filters above the list (AC-14). Each change is a new URL, so a reload or the back button
// keeps it; focus stays on the control, since only the search params change.
function Filters({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: DeviationList
}) {
  const navigate = useNavigate()
  const { filters } = list
  const go = (change: Partial<CaseListFilters>) =>
    void navigate({
      to: '/s/$schoolSlug/avvik',
      params: { schoolSlug },
      search: searchOf({ ...filters, ...change }),
    })
  const toggleSeverity = (severity: CaseListSeverity, on: boolean) =>
    go({
      severity: caseListSeverities.filter((s) =>
        s === severity ? on : filters.severity.includes(s),
      ),
    })
  return (
    <search className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={m.deviations_filter_status()}>
          <Select
            name="status"
            value={filters.status}
            onChange={(e) =>
              go({ status: e.target.value as CaseListFilters['status'] })
            }
          >
            {caseListStatuses.map((s) => (
              <option key={s} value={s}>
                {statusFilterWords[s]()}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.deviations_filter_class()}>
          <Select
            name="class"
            value={filters.classCode ?? ''}
            onChange={(e) => go({ classCode: e.target.value || undefined })}
          >
            <option value="">{m.deviations_class_all()}</option>
            <option value={caseListNone}>{m.deviations_class_none()}</option>
            {list.classes.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.deviations_filter_category()}>
          <Select
            name="category"
            value={filters.category ?? ''}
            onChange={(e) => go({ category: e.target.value || undefined })}
          >
            <option value="">{m.deviations_category_all()}</option>
            <option value={caseListNone}>{m.case_category_none()}</option>
            {list.categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel('deviation', c)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {/* No counts on the chips: a count could tell of cases the viewer cannot see (AC-16). */}
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-2 p-0 font-medium">
          {m.deviations_filter_severity()}
        </legend>
        <div className="flex flex-wrap gap-2">
          <ToggleChip
            pressed={filters.severity.length === 0}
            onPressedChange={() => go({ severity: [] })}
          >
            {m.deviations_severity_all()}
          </ToggleChip>
          {caseListSeverities.map((s) => (
            <ToggleChip
              key={s}
              pressed={filters.severity.includes(s)}
              onPressedChange={(on) => toggleSeverity(s, on)}
            >
              {severityFilterWord(s)}
            </ToggleChip>
          ))}
        </div>
      </fieldset>
    </search>
  )
}
