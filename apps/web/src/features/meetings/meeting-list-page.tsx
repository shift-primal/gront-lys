import {
  caseListMe,
  type MeetingListCursor,
  type MeetingListFilters,
  type MeetingListRow,
  type MeetingListStep,
  type MeetingListTab,
  meetingListTabs,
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
import type { MeetingList } from './actions'
import {
  meetingFiltersOf,
  meetingFiltersPlain,
  meetingSearchOf,
  meetingTabWords,
} from './list-words'
import { listMeetings } from './server'

type More = {
  readonly from: MeetingList
  readonly rows: readonly MeetingListRow[]
  readonly next: MeetingListCursor | undefined
}

const captions: Readonly<Record<MeetingListTab, () => string>> = {
  kommende: () => m.meetings_caption(),
  tidligere: () => m.meetings_caption_past(),
}

// /s/<slug>/moter (spec 0020, AC-14): "Kommende", every open meeting the viewer may see, the
// earliest date first, or "Tidligere", every closed or cancelled one, the latest first, 50 a page
// with "Vis flere", filtered by "Hva slags", "Deltaker" and "Status". An open meeting dated
// before today shows "Referat mangler", and a closed one "Lest av" (`x av y`). "Nytt møte" only
// for those who may create one. At 390px each row is a card.
export function MeetingListPage({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
}) {
  const [more, setMore] = useState<More | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string | undefined>(undefined)
  const current = more?.from === list ? more : undefined
  const rows = current ? [...list.rows, ...current.rows] : list.rows
  const next = current ? current.next : list.next
  const { tab } = list.filters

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
      const answer = await listMeetings({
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
        to="/s/$schoolSlug/moter/ny"
        params={{ schoolSlug }}
        className={cn(buttonStyles({ variant }), 'no-underline')}
      >
        <Icon icon={Plus} />
        {m.meeting_new()}
      </Link>
    ) : undefined

  if (rows.length === 0 && list.anyVisible === false) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={m.meetings_title()} lead={m.meetings_lead()} />
        <EmptyState
          heading={m.meetings_empty_heading()}
          text={list.canCreate ? m.meetings_empty() : m.meetings_empty_member()}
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
        title={m.meetings_title()}
        lead={m.meetings_lead()}
        actions={create('secondary')}
      />
      <Tabs schoolSlug={schoolSlug} />
      <section aria-labelledby="moter-fane" className="flex flex-col gap-4">
        <h2 id="moter-fane" className="text-xl">
          {meetingTabWords[tab]()}
        </h2>
        <Filters schoolSlug={schoolSlug} list={list} />
        {rows.length === 0 ? (
          <Empty schoolSlug={schoolSlug} filters={list.filters} />
        ) : (
          <Table caption={captions[tab]()}>
            <TableHead>
              <tr>
                <TableHeaderCell>{m.meetings_col_when()}</TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_kind()}</TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_title()}</TableHeaderCell>
                <TableHeaderCell>
                  {m.meetings_col_participants()}
                </TableHeaderCell>
                <TableHeaderCell>{m.meetings_col_status()}</TableHeaderCell>
                {tab === 'tidligere' ? (
                  <TableHeaderCell>{m.meetings_col_read()}</TableHeaderCell>
                ) : null}
              </tr>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <Row
                  key={row.reference}
                  schoolSlug={schoolSlug}
                  row={row}
                  today={list.today}
                  showsReads={tab === 'tidligere'}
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
            {failed ? m.meetings_more_failed() : null}
          </InlineStatus>
        </div>
      )}
    </div>
  )
}

function rowLinkId(reference: string): string {
  return `mote-${reference}`
}

function whenText(row: MeetingListRow, today: string): string {
  if (!row.dueOn) return m.meeting_plan_none()
  const date = dayText(row.dueOn, row.dueOn.slice(0, 4) !== today.slice(0, 4))
  return row.startsAt ? m.meetings_when({ date, time: row.startsAt }) : date
}

// "Deltakere": the first two names, then "+n" (said as "og n til").
function Participants({ row }: { readonly row: MeetingListRow }) {
  const participants = row.participants
  if (!participants) return null
  const names = participants.names.map(nameText).join(', ')
  if (participants.more === 0) return <span>{names}</span>
  return (
    <span>
      {names}{' '}
      <span aria-hidden="true">
        {m.meetings_participants_more({ count: participants.more })}
      </span>
      <span className="sr-only">
        {m.meetings_participants_more_label({ count: participants.more })}
      </span>
    </span>
  )
}

// "Lest av" on a closed meeting: `x av y`; on a cancelled one there are no minutes to read.
function readText(row: MeetingListRow): string {
  return row.readBy
    ? m.meetings_read_by({
        read: row.readBy.read,
        participants: row.readBy.participants,
      })
    : m.meetings_read_none()
}

function Row({
  schoolSlug,
  row,
  today,
  showsReads,
}: {
  readonly schoolSlug: string
  readonly row: MeetingListRow
  readonly today: string
  readonly showsReads: boolean
}) {
  return (
    <TableRow>
      <TableCell label={m.meetings_col_when()} header>
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/sak/$reference"
          params={{ schoolSlug, reference: row.reference }}
          className="font-semibold text-text underline underline-offset-2 visited:text-text"
        >
          {whenText(row, today)}
        </Link>
      </TableCell>
      <TableCell label={m.meetings_col_kind()}>
        {categoryLabel('meeting', row.category)}
      </TableCell>
      <TableCell label={m.meetings_col_title()}>
        <span className="break-words">{row.title}</span>
      </TableCell>
      <TableCell label={m.meetings_col_participants()}>
        <Participants row={row} />
      </TableCell>
      <TableCell label={m.meetings_col_status()}>
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={stageTones[row.stage]}>
            {stepLabel('meeting', row.step)}
          </Badge>
          {row.minutesMissing ? (
            <Badge tone="warning">{m.meeting_minutes_missing()}</Badge>
          ) : null}
        </span>
      </TableCell>
      {showsReads ? (
        <TableCell label={m.meetings_col_read()}>{readText(row)}</TableCell>
      ) : null}
    </TableRow>
  )
}

// "Kommende" and "Tidligere" as links in a `TabNav`, each a whole URL, marked as the current page
// when the list shows that tab. The filters carry over to the other tab, all but "Status", whose
// steps belong to one tab only. Built on the URL as it is now, like the filters.
function Tabs({ schoolSlug }: { readonly schoolSlug: string }) {
  return (
    <TabNav label={m.meetings_tabs()}>
      {meetingListTabs.map((key) => (
        <Link
          key={key}
          to="/s/$schoolSlug/moter"
          params={{ schoolSlug }}
          search={(current) => {
            const filters = meetingFiltersOf(current)
            return meetingSearchOf(
              filters.tab === key
                ? filters
                : { ...filters, tab: key, status: undefined },
            )
          }}
          activeOptions={{ exact: true, includeSearch: true }}
          className={tabLinkStyles}
        >
          {meetingTabWords[key]()}
        </Link>
      ))}
    </TabNav>
  )
}

const stepWords = (step: MeetingListStep) => stepLabel('meeting', step)

// "Hva slags", "Deltaker" and "Status" (AC-14). Each change is a new URL, a value equal to its
// default left out of it. A change builds on the URL as it is now, not on the rows last loaded, so
// two quick changes in a row both hold.
function Filters({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
}) {
  const navigate = useNavigate()
  const { filters } = list
  const go = (change: Partial<MeetingListFilters>) =>
    void navigate({
      to: '/s/$schoolSlug/moter',
      params: { schoolSlug },
      search: (current) =>
        meetingSearchOf({ ...meetingFiltersOf(current), ...change }),
    })
  return (
    <search className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label={m.meetings_filter_kind()}>
        <Select
          name="category"
          value={filters.category ?? ''}
          onChange={(e) =>
            go({
              category: (e.target.value ||
                undefined) as MeetingListFilters['category'],
            })
          }
        >
          <option value="">{m.meetings_kind_all()}</option>
          {list.categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabel('meeting', c)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.meetings_filter_participant()}>
        <Select
          name="deltaker"
          value={filters.participant ?? ''}
          onChange={(e) => go({ participant: e.target.value || undefined })}
        >
          <option value="">{m.meetings_participant_all()}</option>
          <option value={caseListMe}>{m.meetings_participant_me()}</option>
          {(list.members ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={m.meetings_filter_status()}>
        <Select
          name="status"
          value={filters.status ?? ''}
          onChange={(e) =>
            go({
              status: (e.target.value || undefined) as
                | MeetingListStep
                | undefined,
            })
          }
        >
          <option value="">{m.meetings_status_all()}</option>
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
  readonly filters: MeetingListFilters
}) {
  if (!meetingFiltersPlain(filters)) {
    return (
      <EmptyState
        heading={m.deviations_filter_empty_heading()}
        text={m.meetings_filter_empty()}
        action={
          <Link
            to="/s/$schoolSlug/moter"
            params={{ schoolSlug }}
            search={meetingSearchOf({
              tab: filters.tab,
              status: undefined,
              participant: undefined,
              category: undefined,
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
  const other: MeetingListTab =
    filters.tab === 'kommende' ? 'tidligere' : 'kommende'
  return (
    <EmptyState
      heading={
        filters.tab === 'kommende'
          ? m.meetings_empty_heading()
          : m.meetings_empty_past_heading()
      }
      text={
        filters.tab === 'kommende'
          ? m.meetings_empty_upcoming()
          : m.meetings_empty_past()
      }
      action={
        <Link
          to="/s/$schoolSlug/moter"
          params={{ schoolSlug }}
          search={meetingSearchOf({ ...filters, tab: other })}
          className={cn(buttonStyles({ variant: 'secondary' }), 'no-underline')}
        >
          {other === 'kommende'
            ? m.meetings_show_upcoming()
            : m.meetings_show_past()}
        </Link>
      }
    />
  )
}
