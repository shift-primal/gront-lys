import {
  type HospiteringListFilters,
  type HospiteringListRow,
  type HospiteringListStep,
  type HospiteringListTab,
  hospiteringListTabs,
  type MeetingListCursor,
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
import { TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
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
import { categoryLabel, dayText, stepLabel } from '#/features/cases/labels'
import { nameText, stageTones } from '#/features/cases/list-words'
import type { HospiteringList } from './actions'
import {
  hospiteringFiltersOf,
  hospiteringFiltersPlain,
  hospiteringSearchOf,
  hospiteringTabWords,
} from './list-words'
import { listHospitering } from './server'

type More = {
  readonly from: HospiteringList
  readonly rows: readonly HospiteringListRow[]
  readonly next: MeetingListCursor | undefined
}

const captions: Readonly<Record<HospiteringListTab, () => string>> = {
  kommende: () => m.hospiterings_caption(),
  tidligere: () => m.hospiterings_caption_past(),
}

// /s/<slug>/hospitering (spec 0026, AC-8): "Kommende", every planned or observed hospitering the
// viewer may see, the earliest date first, or "Tidligere", every closed or cancelled one, the
// latest first, 50 a page with "Vis flere", filtered by "Hva slags", "Status" and, for leaders,
// "Lærer". "Ny hospitering" for those who may create one. At 390px each row is a card.
export function HospiteringListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: HospiteringList
}) {
  const [more, setMore] = useState<More | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string | undefined>(undefined)
  const current = more?.from === list ? more : undefined
  const rows = current ? [...list.rows, ...current.rows] : list.rows
  const next = current ? current.next : list.next
  const { tab } = list.filters
  const lead =
    list.teachers === undefined
      ? m.hospiterings_lead_teacher()
      : m.hospiterings_lead()

  // After "Vis flere", focus moves to the first new row.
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
      const answer = await listHospitering({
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

  const create = (variant: 'primary' | 'secondary') =>
    list.canCreate ? (
      <Link
        to="/s/$schoolSlug/hospitering/ny"
        params={{ schoolSlug }}
        className={cn(buttonStyles({ variant }), 'no-underline')}
      >
        <Icon icon={Plus} />
        {m.hospitering_new()}
      </Link>
    ) : undefined

  if (rows.length === 0 && list.anyVisible === false) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.hospiterings_title()} lead={lead} />
        <EmptyState
          heading={m.hospiterings_none_heading()}
          text={m.hospiterings_empty()}
          action={create('primary')}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.hospiterings_title()}
        lead={lead}
        actions={create('secondary')}
      />
      <Tabs schoolSlug={schoolSlug} />
      <section
        aria-labelledby="hospitering-fane"
        className="flex flex-col gap-4"
      >
        <h2 id="hospitering-fane" className="text-xl">
          {hospiteringTabWords[tab]()}
        </h2>
        <Filters schoolSlug={schoolSlug} list={list} />
        {rows.length === 0 ? (
          <Empty schoolSlug={schoolSlug} filters={list.filters} />
        ) : (
          <Table caption={captions[tab]()}>
            <TableHead>
              <tr>
                <TableHeaderCell>{m.hospiterings_col_date()}</TableHeaderCell>
                <TableHeaderCell>{m.hospiterings_col_kind()}</TableHeaderCell>
                <TableHeaderCell>
                  {m.hospiterings_col_observed()}
                </TableHeaderCell>
                <TableHeaderCell>
                  {m.hospiterings_col_observer()}
                </TableHeaderCell>
                <TableHeaderCell>{m.hospiterings_col_class()}</TableHeaderCell>
                <TableHeaderCell>{m.hospiterings_col_status()}</TableHeaderCell>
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
      </section>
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
            {failed ? m.hospiterings_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `hospitering-${reference}`
}

function dateText(row: HospiteringListRow, today: string): string {
  if (!row.dueOn) return m.hospitering_plan_not_set()
  return dayText(row.dueOn, row.dueOn.slice(0, 4) !== today.slice(0, 4))
}

function namesText(names: readonly (string | undefined)[]): string {
  return names.map(nameText).join(', ')
}

function Row({
  schoolSlug,
  row,
  today,
}: {
  readonly schoolSlug: string
  readonly row: HospiteringListRow
  readonly today: string
}) {
  return (
    <TableRow>
      <TableCell label={m.hospiterings_col_date()} header>
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/sak/$reference"
          params={{ schoolSlug, reference: row.reference }}
          className="font-semibold text-text underline underline-offset-2 visited:text-text"
        >
          {dateText(row, today)}
        </Link>
      </TableCell>
      <TableCell label={m.hospiterings_col_kind()}>
        {categoryLabel('hospitering', row.category)}
      </TableCell>
      <TableCell label={m.hospiterings_col_observed()}>
        {row.people ? namesText(row.people.observed) : null}
      </TableCell>
      <TableCell label={m.hospiterings_col_observer()}>
        {row.people ? namesText(row.people.observers) : null}
      </TableCell>
      <TableCell label={m.hospiterings_col_class()}>
        {row.classLabel ?? m.hospiterings_class_none()}
      </TableCell>
      <TableCell label={m.hospiterings_col_status()}>
        <Badge tone={stageTones[row.stage]}>
          {stepLabel('hospitering', row.step)}
        </Badge>
      </TableCell>
    </TableRow>
  )
}

// "Kommende" and "Tidligere" as links in a `TabNav`, as on "Møter". The filters carry over to
// the other tab, all but "Status", whose steps belong to one tab only.
function Tabs({ schoolSlug }: { readonly schoolSlug: string }) {
  return (
    <TabNav label={m.hospiterings_tabs()}>
      {hospiteringListTabs.map((key) => (
        <Link
          key={key}
          to="/s/$schoolSlug/hospitering"
          params={{ schoolSlug }}
          search={(current) => {
            const filters = hospiteringFiltersOf(current)
            return hospiteringSearchOf(
              filters.tab === key
                ? filters
                : { ...filters, tab: key, status: undefined },
            )
          }}
          activeOptions={{ exact: true, includeSearch: true }}
          className={tabLinkStyles}
        >
          {hospiteringTabWords[key]()}
        </Link>
      ))}
    </TabNav>
  )
}

const stepWords = (step: HospiteringListStep) => stepLabel('hospitering', step)

// "Hva slags", "Lærer" (leaders only) and "Status". Each change is a new URL built on the URL as
// it is now, so two quick changes in a row both hold.
function Filters({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: HospiteringList
}) {
  const navigate = useNavigate()
  const { filters } = list
  const go = (change: Partial<HospiteringListFilters>) =>
    void navigate({
      to: '/s/$schoolSlug/hospitering',
      params: { schoolSlug },
      search: (current) =>
        hospiteringSearchOf({ ...hospiteringFiltersOf(current), ...change }),
    })
  return (
    <search className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label={m.hospiterings_filter_kind()}>
        <Select
          name="category"
          value={filters.category ?? ''}
          onChange={(e) =>
            go({
              category: (e.target.value ||
                undefined) as HospiteringListFilters['category'],
            })
          }
        >
          <option value="">{m.hospiterings_kind_all()}</option>
          {list.categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabel('hospitering', c)}
            </option>
          ))}
        </Select>
      </Field>
      {list.teachers === undefined ? null : (
        <Field label={m.hospiterings_filter_teacher()}>
          <Select
            name="laerer"
            value={filters.teacher ?? ''}
            onChange={(e) => go({ teacher: e.target.value || undefined })}
          >
            <option value="">{m.hospiterings_teacher_all()}</option>
            {list.teachers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label={m.hospiterings_filter_status()}>
        <Select
          name="status"
          value={filters.status ?? ''}
          onChange={(e) =>
            go({
              status: (e.target.value || undefined) as
                | HospiteringListStep
                | undefined,
            })
          }
        >
          <option value="">{m.hospiterings_status_all()}</option>
          {list.steps.map((s) => (
            <option key={s} value={s}>
              {stepWords(s)}
            </option>
          ))}
        </Select>
      </Field>
    </search>
  )
}

// An empty tab says so, with a way on; an empty filter offers to reset the filters, keeping the
// tab.
function Empty({
  schoolSlug,
  filters,
}: {
  readonly schoolSlug: string
  readonly filters: HospiteringListFilters
}) {
  if (!hospiteringFiltersPlain(filters)) {
    return (
      <EmptyState
        heading={m.deviations_filter_empty_heading()}
        text={m.hospiterings_filter_empty()}
        action={
          <Link
            to="/s/$schoolSlug/hospitering"
            params={{ schoolSlug }}
            search={hospiteringSearchOf({
              tab: filters.tab,
              status: undefined,
              category: undefined,
              teacher: undefined,
            })}
            className={cn(
              buttonStyles({ variant: 'secondary' }),
              'no-underline',
            )}
          >
            {m.deviations_filter_reset()}
          </Link>
        }
      />
    )
  }
  const other: HospiteringListTab =
    filters.tab === 'kommende' ? 'tidligere' : 'kommende'
  return (
    <EmptyState
      heading={
        filters.tab === 'kommende'
          ? m.hospiterings_empty_heading()
          : m.hospiterings_empty_past_heading()
      }
      text={
        filters.tab === 'kommende'
          ? m.hospiterings_empty_upcoming()
          : m.hospiterings_empty_past()
      }
      action={
        <Link
          to="/s/$schoolSlug/hospitering"
          params={{ schoolSlug }}
          search={hospiteringSearchOf({ ...filters, tab: other })}
          className={cn(buttonStyles({ variant: 'secondary' }), 'no-underline')}
        >
          {other === 'kommende'
            ? m.hospiterings_show_upcoming()
            : m.hospiterings_show_past()}
        </Link>
      }
    />
  )
}
