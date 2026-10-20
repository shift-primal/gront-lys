import {
  type CaseListInvolving,
  type CaseListRow,
  caseListInvolving,
  caseListMe,
  caseListNone,
  type FollowUpListDue,
  type FollowUpListFilters,
  type FollowUpListStatus,
  followUpListDues,
  followUpListStatuses,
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
import type { FollowUpList } from './follow-up-actions'
import { categoryLabel, dayText, severityLabel, stepLabel } from './labels'
import {
  followUpDueWords,
  followUpFiltersOf,
  followUpPresetWords,
  followUpSearchOf,
  followUpStatusWords,
  nameText,
  stageTones,
} from './list-words'
import { listFollowUps } from './server'

type More = {
  readonly from: FollowUpList
  readonly rows: readonly CaseListRow[]
  readonly next: number | undefined
}

const involvingWords: Readonly<Record<CaseListInvolving, () => string>> = {
  meg: () => m.follow_ups_involving_me(),
  alle: () => m.follow_ups_involving_all(),
}

// /s/<slug>/tiltak (spec 0019, AC-12): every follow up the viewer may see, newest first, with the
// three presets and the filters above. "Gjelder meg" by default for everyone but leaders; "Nytt
// tiltak" only for those who may create one. At 390px each row is a card with reference, title,
// owner, deadline and status.
export function FollowUpListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: FollowUpList
}) {
  const [more, setMore] = useState<More | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string | undefined>(undefined)
  const current = more?.from === list ? more : undefined
  const rows = current ? [...list.rows, ...current.rows] : list.rows
  const next = current ? current.next : list.next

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
      const answer = await listFollowUps({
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
        to="/s/$schoolSlug/tiltak/ny"
        params={{ schoolSlug }}
        className={cn(buttonStyles({ variant }), 'no-underline')}
      >
        <Icon icon={Plus} />
        {m.follow_up_new()}
      </Link>
    ) : undefined

  if (rows.length === 0 && list.anyVisible === false) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.follow_ups_title()} lead={m.follow_ups_lead()} />
        <EmptyState
          heading={m.follow_ups_empty_heading()}
          text={
            list.seesAll
              ? m.follow_ups_empty()
              : list.canCreate
                ? m.follow_ups_empty_deputy()
                : m.follow_ups_empty_member()
          }
          action={
            create('primary') ?? (
              <Link
                to="/s/$schoolSlug/innboks"
                params={{ schoolSlug }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                {m.nav_inbox()}
              </Link>
            )
          }
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.follow_ups_title()}
        lead={m.follow_ups_lead()}
        actions={create('secondary')}
      />
      <Presets schoolSlug={schoolSlug} list={list} />
      <Filters schoolSlug={schoolSlug} list={list} />
      {rows.length === 0 ? (
        <EmptyState
          heading={m.deviations_filter_empty_heading()}
          text={m.follow_ups_filter_empty()}
          action={
            <Link
              to="/s/$schoolSlug/tiltak"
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
        <Table caption={m.follow_ups_caption()}>
          <TableHead>
            <tr>
              <TableHeaderCell>{m.deviations_col_reference()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_title()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_class()}</TableHeaderCell>
              <TableHeaderCell>{m.follow_ups_col_priority()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_owner()}</TableHeaderCell>
              <TableHeaderCell>{m.follow_ups_col_due()}</TableHeaderCell>
              <TableHeaderCell>{m.deviations_col_status()}</TableHeaderCell>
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
            {failed ? m.follow_ups_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `tiltak-${reference}`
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
  const withYear =
    row.dueOn !== undefined && row.dueOn.slice(0, 4) !== today.slice(0, 4)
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
      <TableCell label={m.deviations_col_title()}>
        <span className="break-words">{row.title}</span>
      </TableCell>
      <TableCell label={m.deviations_col_class()} wideOnly>
        {row.classLabel ?? m.deviations_class_none()}
      </TableCell>
      <TableCell label={m.follow_ups_col_priority()} wideOnly>
        {severityLabel(row.severity)}
      </TableCell>
      <TableCell label={m.deviations_col_owner()}>
        {nameText(row.ownerName)}
      </TableCell>
      <TableCell label={m.follow_ups_col_due()}>
        <span className="flex flex-wrap items-center gap-2">
          {row.dueOn ? dayText(row.dueOn, withYear) : m.follow_ups_due_none()}
          {row.overdue ? (
            <Badge tone="danger">{m.follow_ups_overdue()}</Badge>
          ) : null}
        </span>
      </TableCell>
      <TableCell label={m.deviations_col_status()}>
        <Badge tone={stageTones[row.stage]}>
          {stepLabel(row.type, row.step)}
        </Badge>
      </TableCell>
    </TableRow>
  )
}

// The three preset links above the filters (AC-12): each is a whole URL, marked as the current page
// when the list shows exactly that. No counts: a count could tell of cases the viewer cannot see.
function Presets({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: FollowUpList
}) {
  return (
    <TabNav label={m.follow_ups_presets()}>
      {list.presets.map((preset) => (
        <Link
          key={preset.key}
          to="/s/$schoolSlug/tiltak"
          params={{ schoolSlug }}
          search={followUpSearchOf(preset.filters, list.defaultInvolving)}
          activeOptions={{ exact: true, includeSearch: true }}
          className={tabLinkStyles}
        >
          {followUpPresetWords[preset.key]()}
        </Link>
      ))}
    </TabNav>
  )
}

// "Ansvarlig", "Gjelder", "Status", "Frist" and "Hva slags" (AC-12). Each change is a new URL, a
// value equal to its default left out of it; `kontroll=meg` from the preset goes once the status
// leaves "Til kontroll", since no filter shows it.
// A change builds on the URL as it is now, not on the rows last loaded, so two quick changes in a
// row both hold.
function Filters({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: FollowUpList
}) {
  const navigate = useNavigate()
  const { filters } = list
  const go = (change: Partial<FollowUpListFilters>) =>
    void navigate({
      to: '/s/$schoolSlug/tiltak',
      params: { schoolSlug },
      search: (current) =>
        followUpSearchOf(
          { ...followUpFiltersOf(current), ...change },
          list.defaultInvolving,
        ),
    })
  return (
    <search className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label={m.follow_ups_filter_owner()}>
        <Select
          name="ansvarlig"
          value={filters.owner ?? ''}
          onChange={(e) => go({ owner: e.target.value || undefined })}
        >
          <option value="">{m.follow_ups_owner_all()}</option>
          <option value={caseListMe}>{m.follow_ups_owner_me()}</option>
          {(list.members ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.follow_ups_filter_involving()}>
        <Select
          name="involving"
          value={filters.involving}
          onChange={(e) =>
            go({ involving: e.target.value as CaseListInvolving })
          }
        >
          {caseListInvolving.map((i) => (
            <option key={i} value={i}>
              {involvingWords[i]()}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.deviations_filter_status()}>
        <Select
          name="status"
          value={filters.status}
          onChange={(e) => go({ status: e.target.value as FollowUpListStatus })}
        >
          {followUpListStatuses.map((s) => (
            <option key={s} value={s}>
              {followUpStatusWords[s]()}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.follow_ups_filter_due()}>
        <Select
          name="frist"
          value={filters.due}
          onChange={(e) => go({ due: e.target.value as FollowUpListDue })}
        >
          {followUpListDues.map((d) => (
            <option key={d} value={d}>
              {followUpDueWords[d]()}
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
          <option value="">{m.follow_ups_category_all()}</option>
          <option value={caseListNone}>{m.case_category_none()}</option>
          {list.categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabel('follow_up', c)}
            </option>
          ))}
        </Select>
      </Field>
    </search>
  )
}
