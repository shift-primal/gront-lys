import {
  countdownView,
  meeting,
  minutesMissing,
  type SakerCursor,
  type SakerFilters,
  type SakerKind,
  type SakerRow,
  type SakerStatus,
  sakerFilterCount,
  sakerFilters,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import type { ClassOption } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { Drawer } from '@gront-lys/ui/drawer'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { SlidersHorizontal } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows, useLeavingRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { Select } from '@gront-lys/ui/select'
import { ToggleChip } from '@gront-lys/ui/toggle-chip'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  badgeCode,
  CaseCountdown,
  dateText,
  heldEvent,
  kindOf,
} from './case-row'
import { stepLabel } from './labels'
import type { SakerList } from './saker-actions'
import { listSaker } from './server'
import { type SplitSearch, sakerSearch, sakerTarget } from './split-search'

const kindWords: Readonly<Record<SakerKind, () => string>> = {
  avv: m.saker_kind_avv,
  tea: m.saker_kind_tea,
  til: m.saker_kind_til,
  hos: m.saker_kind_hos,
  mot: m.saker_kind_mot,
}

const rowLinkId = (reference: string) => `saker-row-${reference}`
const keyOf = (row: SakerRow) => row.reference

// Saker (spec 0032, AC-14): one list for every kind of case the member may see. Kind chips narrow
// it, "Filtrer" opens the sheet with status, owner and class, all in the URL; 50 rows load, then
// "Vis flere" loads the next 50 and moves focus to the first new one. Beside an open record the
// list's heading is an `h2` and the open row is marked (AC-16).
export function SakerPage({
  schoolSlug,
  list,
  selected,
}: {
  readonly schoolSlug: string
  readonly list: SakerList
  readonly selected?: string | undefined
}) {
  const { filters, now } = list
  const [more, setMore] = useState<{
    // The first page these rows follow: a new one (other filters, or after an action) drops them.
    readonly from: SakerList
    readonly rows: readonly SakerRow[]
    readonly next: SakerCursor | undefined
  }>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [focusRef, setFocusRef] = useState<string>()
  useEffect(() => {
    if (!focusRef) return
    document.getElementById(rowLinkId(focusRef))?.focus()
    setFocusRef(undefined)
  }, [focusRef])

  const extra = more?.from === list ? more : undefined
  const rows = extra ? [...list.rows, ...extra.rows] : list.rows
  const next = extra ? extra.next : list.nextAfter
  const search = sakerSearch(filters)
  // Other filters show another list: its old rows go at once, they do not fold.
  const shown = useLeavingRows(rows, keyOf, JSON.stringify(search))
  const defaults = filters.type === undefined && sakerFilterCount(filters) === 0

  async function loadMore() {
    if (!next) return
    setLoading(true)
    setFailed(false)
    const answer = await listSaker({
      data: { slug: schoolSlug, ...filters, after: next },
    }).catch(() => undefined)
    setLoading(false)
    if (!answer?.ok) {
      setFailed(true)
      return
    }
    setMore({
      from: list,
      rows: [...(extra?.rows ?? []), ...answer.value.rows],
      next: answer.value.nextAfter,
    })
    setFocusRef(answer.value.rows[0]?.reference)
  }

  return (
    <div>
      <PageHeader title={m.nav_cases()} level={selected ? 2 : 1} />
      <div className="mt-4 mb-3 flex items-start gap-2">
        <KindChips
          kinds={list.kinds}
          current={filters.type}
          schoolSlug={schoolSlug}
          filters={filters}
          selected={selected}
        />
        <FilterSheet
          filters={filters}
          classes={list.classes}
          schoolSlug={schoolSlug}
          selected={selected}
        />
      </div>
      {rows.length === 0 ? (
        defaults ? (
          <EmptyState
            heading={m.saker_empty_title()}
            text={m.saker_empty_text()}
            action={
              <Link to="/s/$schoolSlug/meld" params={{ schoolSlug }}>
                {m.nav_meld()}
              </Link>
            }
          />
        ) : (
          <EmptyState
            heading={m.saker_empty_filtered_title()}
            text={m.saker_empty_filtered_text()}
            action={
              <Link {...sakerTarget(schoolSlug, selected, {})}>
                {m.saker_empty_filtered_reset()}
              </Link>
            }
          />
        )
      ) : (
        <>
          <p className="mb-2 text-sm text-text-muted tabular-nums">
            {metaLine(filters.status, rows.length, next !== undefined)}
          </p>
          <ListRows>
            {shown.map(({ row, key, leaving }) => (
              <SakerListRow
                key={key}
                row={row}
                schoolSlug={schoolSlug}
                search={search}
                now={now}
                selected={row.reference === selected}
                leaving={leaving}
              />
            ))}
          </ListRows>
          {next ? (
            <div className="mt-4 flex flex-col items-start gap-2">
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => void loadMore()}
              >
                {loading ? m.saker_more_busy() : m.saker_more()}
              </Button>
              <InlineStatus tone="danger">
                {failed ? m.saker_more_failed() : undefined}
              </InlineStatus>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

function metaLine(status: SakerStatus, count: number, more: boolean): string {
  const counted = more
    ? m.saker_meta_count_many({ count })
    : count === 1
      ? m.saker_meta_count_one()
      : m.saker_meta_count({ count })
  switch (status) {
    case 'open':
      return m.saker_order_open({ count: counted })
    case 'closed':
      return m.saker_order_closed({ count: counted })
    case 'all':
      return m.saker_order_all({ count: counted })
  }
}

function KindChips({
  kinds,
  current,
  schoolSlug,
  filters,
  selected,
}: {
  readonly kinds: readonly SakerKind[]
  readonly current: SakerKind | undefined
  readonly schoolSlug: string
  readonly filters: SakerFilters
  readonly selected: string | undefined
}) {
  const navigate = useNavigate()
  // Beside an open record the record stays open (spec 0032, AC-16).
  const choose = (type: SakerKind | undefined) =>
    void navigate(
      sakerTarget(schoolSlug, selected, sakerSearch({ ...filters, type })),
    )
  return (
    // Wrapped, never scrolled: every kind stays in view, also in the narrow list beside a record.
    // biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not a fieldset of inputs
    <div
      role="group"
      aria-label={m.saker_kinds_label()}
      className="flex min-w-0 flex-1 flex-wrap gap-1.5"
    >
      <ToggleChip
        pressed={current === undefined}
        onPressedChange={() => choose(undefined)}
      >
        {m.saker_kind_all()}
      </ToggleChip>
      {kinds.map((kind) => (
        <ToggleChip
          key={kind}
          pressed={current === kind}
          onPressedChange={() => choose(current === kind ? undefined : kind)}
        >
          {kindWords[kind]()}
        </ToggleChip>
      ))}
    </div>
  )
}

const statusWords: Readonly<Record<SakerStatus, () => string>> = {
  open: m.saker_status_open,
  closed: m.saker_status_closed,
  all: m.saker_status_all,
}

// "Filtrer (n)" (AC-14): a bottom sheet on a phone, a dialog from 1024px. The choices apply on
// "Vis saker"; "Nullstill" puts them back to the defaults first.
function FilterSheet({
  filters,
  classes,
  schoolSlug,
  selected,
}: {
  readonly filters: SakerFilters
  readonly classes: readonly ClassOption[]
  readonly schoolSlug: string
  readonly selected: string | undefined
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const count = sakerFilterCount(filters)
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
            setDraft(sakerFilters.parse(router.latestLocation.search))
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
        title={m.saker_filter_title()}
        side="bottom"
      >
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            setOpen(false)
            void navigate(sakerTarget(schoolSlug, selected, sakerSearch(draft)))
          }}
        >
          <Field label={m.saker_filter_status()} layout="group">
            <RadioGroup
              value={draft.status}
              onValueChange={(status) =>
                setDraft({ ...draft, status: status as SakerStatus })
              }
            >
              {(['open', 'closed', 'all'] as const).map((status) => (
                <Radio
                  key={status}
                  value={status}
                  label={statusWords[status]()}
                />
              ))}
            </RadioGroup>
          </Field>
          <Field label={m.saker_filter_owner()} layout="group">
            <RadioGroup
              value={draft.owner}
              onValueChange={(owner) =>
                setDraft({ ...draft, owner: owner === 'me' ? 'me' : 'all' })
              }
            >
              <Radio value="all" label={m.saker_owner_all()} />
              <Radio value="me" label={m.saker_owner_me()} />
            </RadioGroup>
          </Field>
          <Field label={m.saker_filter_class()}>
            <Select
              value={draft.class ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, class: e.target.value || undefined })
              }
            >
              <option value="">{m.saker_class_all()}</option>
              {classes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
              <option value="_none">{m.saker_class_none()}</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setDraft({ type: draft.type, status: 'open', owner: 'all' })
              }
            >
              {m.saker_filter_reset()}
            </Button>
            <Button type="submit">{m.saker_filter_apply()}</Button>
          </div>
        </form>
      </Drawer>
    </>
  )
}

function SakerListRow({
  row,
  schoolSlug,
  search,
  now,
  selected,
  leaving,
}: {
  readonly row: SakerRow
  readonly schoolSlug: string
  readonly search: SplitSearch
  readonly now: Date
  readonly selected: boolean
  readonly leaving: boolean
}) {
  const view = countdownView(
    {
      ...row,
      minutesMissing:
        row.kind === meeting.key &&
        minutesMissing({ stage: row.stage, dueOn: row.dueOn }, osloDay(now)),
      held: heldEvent(row.kind, row.stage),
    },
    now,
  )
  const meta = row.closedOn
    ? row.stage === 'cancelled'
      ? m.saker_row_cancelled({ date: dateText(row.closedOn) })
      : m.saker_row_closed({ date: dateText(row.closedOn) })
    : row.ownerName
      ? m.saker_row_meta({
          step: stepLabel(row.kind, row.stepKey),
          owner: row.ownerName,
        })
      : stepLabel(row.kind, row.stepKey)
  return (
    <ListRow
      render={
        <Link
          id={rowLinkId(row.reference)}
          to="/s/$schoolSlug/saker/$reference"
          params={{ schoolSlug, reference: row.reference }}
          search={search}
        />
      }
      reference={row.reference}
      lead={
        <KindBadge kind={kindOf(row.kind)} code={badgeCode(row.reference)} />
      }
      title={row.title}
      meta={meta}
      trail={<CaseCountdown view={view} type={row.kind} />}
      selected={selected}
      leaving={leaving}
    />
  )
}
