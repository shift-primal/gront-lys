import {
  caseListMe,
  countdownView,
  type MeetingListCursor,
  type MeetingListFilters,
  type MeetingListRow,
  type MeetingListStep,
  type MeetingListTab,
  meetingListTabs,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Drawer } from '@gront-lys/ui/drawer'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Plus, SlidersHorizontal } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { badgeCode, CaseCountdown, heldEvent } from '#/features/cases/case-row'
import { categoryLabel, dayText, stepLabel } from '#/features/cases/labels'
import { moterTarget } from '#/features/cases/split-search'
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

// /s/<slug>/moter (spec 0020, AC-14): "Kommende", every open meeting the viewer may see, the
// earliest date first, or "Tidligere", every closed or cancelled one, the latest first, 50 a page
// with "Vis flere", filtered by "Hva slags", "Deltaker" and "Status". An open meeting dated
// before today shows "Referat mangler", and a closed one "Lest av" (`x av y`). "Nytt møte" only
// for those who may create one. Rows in the one row pattern, the filters in the Filtrer sheet, and
// beside an open meeting the list's heading is an `h2` and its row marked (spec 0032, AC-15, AC-16).
export function MeetingListPage({
  schoolSlug,
  list,
  selected,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
  readonly selected?: string | undefined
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
        to="/s/$schoolSlug/meld/mote"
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
        <PageHeader
          title={m.meetings_title()}
          lead={m.meetings_lead()}
          level={selected ? 2 : 1}
        />
        <EmptyState
          heading={m.meetings_none_heading()}
          text={list.canCreate ? m.meetings_empty() : m.meetings_empty_member()}
          action={
            create('primary') ?? (
              <Link to="/s/$schoolSlug/i-dag" params={{ schoolSlug }}>
                {m.nav_go_today()}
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
        level={selected ? 2 : 1}
      />
      {/* Filtrer sits on the tabs' row, as it sits beside the chips in Saker. */}
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <Tabs schoolSlug={schoolSlug} list={list} selected={selected} />
        </div>
        <FilterSheet schoolSlug={schoolSlug} list={list} selected={selected} />
      </div>
      <section aria-labelledby="moter-fane" className="flex flex-col gap-3">
        {/* The tab above already shows its name, so the heading is there for screen readers. */}
        <h2 id="moter-fane" className="sr-only">
          {meetingTabWords[tab]()}
        </h2>
        {rows.length === 0 ? (
          <Empty
            schoolSlug={schoolSlug}
            filters={list.filters}
            selected={selected}
          />
        ) : (
          <ListRows>
            {rows.map((row) => (
              <Row
                key={row.reference}
                schoolSlug={schoolSlug}
                row={row}
                list={list}
                showsReads={tab === 'tidligere'}
                selected={row.reference === selected}
              />
            ))}
          </ListRows>
        )}
      </section>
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

// "Lest av" on a closed meeting: `x av y`; on a cancelled one there are no minutes to read.
function readText(row: MeetingListRow): string {
  return row.readBy
    ? m.meetings_read_by({
        read: row.readBy.read,
        participants: row.readBy.participants,
      })
    : m.meetings_read_none()
}

// One meeting as a row (spec 0032, AC-11): the badge, the title, when and what kind (and "Lest av"
// under "Tidligere"), and the countdown to its date, "referat mangler" once it has passed with no
// minutes. It opens the meeting's one address with Møter beside it (`fra=moter`).
function Row({
  schoolSlug,
  row,
  list,
  showsReads,
  selected,
}: {
  readonly schoolSlug: string
  readonly row: MeetingListRow
  readonly list: MeetingList
  readonly showsReads: boolean
  readonly selected: boolean
}) {
  const when = whenText(row, list.today)
  const kind = categoryLabel('meeting', row.category)
  const view = countdownView(
    {
      dueOn: row.dueOn,
      stage: row.stage,
      backfill: false,
      minutesMissing: row.minutesMissing,
      held: heldEvent('meeting', row.stage),
    },
    list.now,
  )
  return (
    <ListRow
      render={
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/saker/$reference"
          params={{ schoolSlug, reference: row.reference }}
          search={{ fra: 'moter', ...meetingSearchOf(list.filters) }}
        />
      }
      reference={row.reference}
      lead={<KindBadge kind="mot" code={badgeCode(row.reference)} />}
      title={row.title}
      meta={
        showsReads
          ? m.meetings_row_meta_read({ when, kind, read: readText(row) })
          : m.meetings_row_meta({ when, kind })
      }
      trail={<CaseCountdown view={view} type="meeting" />}
      selected={selected}
    />
  )
}

// "Kommende" and "Tidligere" as links in a `TabNav`, each a whole URL, marked as the current page
// when the list shows that tab. The filters carry over to the other tab, all but "Status", whose
// steps belong to one tab only. Beside an open record the record stays open.
function Tabs({
  schoolSlug,
  list,
  selected,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
  readonly selected: string | undefined
}) {
  const { filters } = list
  return (
    <TabNav label={m.meetings_tabs()}>
      {meetingListTabs.map((key) => (
        <Link
          key={key}
          {...moterTarget(
            schoolSlug,
            selected,
            meetingSearchOf(
              filters.tab === key
                ? filters
                : { ...filters, tab: key, status: undefined },
            ),
          )}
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

// "Hva slags", "Deltaker" and "Status" (AC-14), in the Filtrer sheet (spec 0032, AC-15): a bottom
// sheet on a phone, a dialog from 1024px. The choices apply on "Vis møter" as a new URL, each value
// equal to its default left out of it, the tab kept.
function FilterSheet({
  schoolSlug,
  list,
  selected,
}: {
  readonly schoolSlug: string
  readonly list: MeetingList
  readonly selected: string | undefined
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const { filters } = list
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const count = [filters.category, filters.participant, filters.status].filter(
    (value) => value !== undefined,
  ).length
  return (
    <>
      <div className="shrink-0">
        <Button
          variant="secondary"
          aria-label={
            count > 0 ? m.saker_filter_count_label({ count }) : undefined
          }
          onClick={() => {
            // Seeded from the address, not the loaded list: right after a reset link
            // the old list is still on screen until its reload ends, and would bring
            // the old filters back.
            setDraft(meetingFiltersOf(router.latestLocation.search))
            setOpen(true)
          }}
        >
          <Icon icon={SlidersHorizontal} />
          {count > 0 ? m.saker_filter_count({ count }) : m.saker_filter()}
        </Button>
      </div>
      <Drawer
        open={open}
        onOpenChange={setOpen}
        title={m.meetings_filter_title()}
        side="bottom"
      >
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            setOpen(false)
            void navigate(
              moterTarget(schoolSlug, selected, meetingSearchOf(draft)),
            )
          }}
        >
          <Field label={m.meetings_filter_kind()}>
            <Select
              name="category"
              value={draft.category ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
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
              value={draft.participant ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, participant: e.target.value || undefined })
              }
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
              value={draft.status ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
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
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setDraft({
                  tab: draft.tab,
                  status: undefined,
                  participant: undefined,
                  category: undefined,
                })
              }
            >
              {m.saker_filter_reset()}
            </Button>
            <Button type="submit">{m.meetings_filter_apply()}</Button>
          </div>
        </form>
      </Drawer>
    </>
  )
}

// An empty tab says so, with a way on; an empty filter offers to reset the filters, keeping the
// tab.
function Empty({
  schoolSlug,
  filters,
  selected,
}: {
  readonly schoolSlug: string
  readonly filters: MeetingListFilters
  readonly selected: string | undefined
}) {
  if (!meetingFiltersPlain(filters)) {
    return (
      <EmptyState
        heading={m.deviations_filter_empty_heading()}
        text={m.meetings_filter_empty()}
        action={
          <Link
            {...moterTarget(
              schoolSlug,
              selected,
              meetingSearchOf({
                tab: filters.tab,
                status: undefined,
                participant: undefined,
                category: undefined,
              }),
            )}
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
          {...moterTarget(
            schoolSlug,
            selected,
            meetingSearchOf({ ...filters, tab: other }),
          )}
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
