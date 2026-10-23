import {
  type AuthorisableClassCode,
  authorisableClassCodes,
  type TeacherListSort,
  type TeacherListStatus,
  teacherListSorts,
  teacherListStatuses,
} from '@gront-lys/core/people'
import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Countdown } from '@gront-lys/ui/countdown'
import { Drawer } from '@gront-lys/ui/drawer'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Search, SlidersHorizontal } from '@gront-lys/ui/icons'
import { Input } from '@gront-lys/ui/input'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Radio, RadioGroup } from '@gront-lys/ui/radio-group'
import { Select } from '@gront-lys/ui/select'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { roleWord } from '#/features/people/words'
import type { TeacherListRow } from './actions'
import {
  laerereTarget,
  type TeacherListFilters,
  type TeacherListSearch,
  teacherFilterCount,
  teacherFiltersOf,
  teacherListSearch,
  teacherSearchOf,
} from './search'
import type { TeacherList } from './split-view'
import { TeachersTabs } from './teachers-tabs'
import { day, monthYear, statusWord } from './words'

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

// /s/<slug>/laerere (spec 0013, AC-2, AC-3; spec 0032, AC-11, AC-16): the school's teachers, deputies
// and leader as rows, with a search, and the status, class and order in the Filtrer sheet, all kept
// in the URL. Beside an open card the heading is an `h2`, the open row is marked, and every link
// here keeps the card open. For the active faglig leder only.
export function TeacherListPage({
  schoolSlug,
  list,
  selected,
}: {
  readonly schoolSlug: string
  readonly list: TeacherList
  readonly selected: string | undefined
}) {
  const { filters, rows, page, pageCount } = list
  const navigate = useNavigate()
  const [typed, setTyped] = useState(filters.q ?? '')
  const search = teacherSearchOf(filters)
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={m.teachers_title()}
        lead={selected ? undefined : m.teachers_lead()}
        level={selected ? 2 : 1}
      />
      <TeachersTabs
        schoolSlug={schoolSlug}
        red={list.red}
        onCard={selected !== undefined}
      />
      <div className="flex items-end gap-2">
        <search className="min-w-0 flex-1">
          <form
            noValidate
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void navigate(
                laerereTarget(
                  schoolSlug,
                  selected,
                  teacherSearchOf({ ...filters, q: typed.trim(), page: 1 }),
                ),
              )
            }}
          >
            <div className="min-w-0 flex-1">
              <Field
                label={m.teachers_search()}
                hint={m.teachers_search_hint()}
              >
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
            <Button
              type="submit"
              variant="secondary"
              iconOnly
              aria-label={m.teachers_search_submit()}
            >
              <Icon icon={Search} />
            </Button>
          </form>
        </search>
        <FilterSheet
          filters={filters}
          classChoices={list.classChoices}
          schoolSlug={schoolSlug}
          selected={selected}
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          heading={m.teachers_empty_heading()}
          text={m.teachers_empty()}
          action={
            <Link
              {...laerereTarget(schoolSlug, selected, {})}
              className={buttonStyles({ variant: 'secondary' })}
              onClick={() => setTyped('')}
            >
              {m.teachers_empty_action()}
            </Link>
          }
        />
      ) : (
        <ListRows aria-label={m.teachers_caption()}>
          {rows.map((row) => (
            <TeacherRow
              key={row.id}
              schoolSlug={schoolSlug}
              row={row}
              search={search}
              selected={row.id === selected}
            />
          ))}
        </ListRows>
      )}
      {pageCount > 1 ? (
        <Pages
          schoolSlug={schoolSlug}
          selected={selected}
          filters={filters}
          page={page}
          pageCount={pageCount}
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

// One person: the initials, the name, then role, classes and what they teach on the second line;
// on the right the status when it is not plain "Aktiv", else when the approval period ends, or
// that none is recorded.
function TeacherRow({
  schoolSlug,
  row,
  search,
  selected,
}: {
  readonly schoolSlug: string
  readonly row: TeacherListRow
  readonly search: TeacherListSearch
  readonly selected: boolean
}) {
  const status = statusWord(row.status)
  const classes = [
    row.classes.join(', '),
    row.classesWaiting ? m.teachers_classes_waiting() : '',
  ]
    .filter(Boolean)
    .join(' ')
  const meta = [
    roleWord(row.role),
    classes,
    ...teachingMarkers(row).map((marker) => marker.text),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/laerere/$memberId"
          params={{ schoolSlug, memberId: row.id }}
          search={search}
        />
      }
      selected={selected}
      lead={<Avatar initials={initialsOf(row.name)} size="sm" />}
      title={row.name}
      meta={meta}
      trail={
        row.status !== 'active' ? (
          <Badge tone={status.tone}>{status.text}</Badge>
        ) : row.periodEndsOn ? (
          <Countdown
            tone="muted"
            prefix={m.teachers_row_period()}
            value={monthYear(row.periodEndsOn)}
            text={m.teachers_row_period_text({ date: day(row.periodEndsOn) })}
          />
        ) : (
          // No period recorded is a gap Klasser flags too, so it shows, not only in the name.
          <Badge tone="warning">{m.teachers_row_no_period_short()}</Badge>
        )
      }
    />
  )
}

function FilterSheet({
  filters,
  classChoices,
  schoolSlug,
  selected,
}: {
  readonly filters: TeacherListFilters
  readonly classChoices: TeacherList['classChoices']
  readonly schoolSlug: string
  readonly selected: string | undefined
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const count = teacherFilterCount(filters)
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
            setDraft(
              teacherFiltersOf(
                teacherListSearch.parse(router.latestLocation.search),
              ),
            )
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
        title={m.teachers_filter_title()}
        side="bottom"
      >
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            setOpen(false)
            void navigate(
              laerereTarget(
                schoolSlug,
                selected,
                teacherSearchOf({ ...draft, page: 1 }),
              ),
            )
          }}
        >
          <Field label={m.teachers_filter()} layout="group">
            <RadioGroup
              value={draft.status}
              onValueChange={(status) =>
                setDraft({
                  ...draft,
                  status:
                    teacherListStatuses.find((s) => s === status) ?? 'current',
                })
              }
            >
              {teacherListStatuses.map((s) => (
                <Radio key={s} value={s} label={filterWords[s]()} />
              ))}
            </RadioGroup>
          </Field>
          <Field label={m.teachers_filter_class()}>
            <Select
              name="klasse"
              value={draft.classCode ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  classCode: authorisableClassCodes.find(
                    (c): c is AuthorisableClassCode => c === e.target.value,
                  ),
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
          <Field label={m.teachers_sort()} layout="group">
            <RadioGroup
              value={draft.sort}
              onValueChange={(sort) =>
                setDraft({
                  ...draft,
                  sort: teacherListSorts.find((s) => s === sort) ?? 'name',
                })
              }
            >
              {teacherListSorts.map((s) => (
                <Radio key={s} value={s} label={sortWords[s]()} />
              ))}
            </RadioGroup>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  status: 'current',
                  classCode: undefined,
                  sort: 'name',
                })
              }
            >
              {m.saker_filter_reset()}
            </Button>
            <Button type="submit">{m.teachers_filter_apply()}</Button>
          </div>
        </form>
      </Drawer>
    </>
  )
}

function Pages({
  schoolSlug,
  selected,
  filters,
  page,
  pageCount,
}: {
  readonly schoolSlug: string
  readonly selected: string | undefined
  readonly filters: TeacherListFilters
  readonly page: number
  readonly pageCount: number
}) {
  const target = (side: number) =>
    laerereTarget(
      schoolSlug,
      selected,
      teacherSearchOf({ ...filters, page: side }),
    )
  return (
    <nav
      aria-label={m.admin_pages_label()}
      className="flex flex-wrap items-center gap-3"
    >
      {page > 1 ? (
        <Link
          {...target(page - 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_previous()}
        </Link>
      ) : null}
      <span className="tabular-nums">
        {m.admin_page_of({ page, count: pageCount })}
      </span>
      {page < pageCount ? (
        <Link
          {...target(page + 1)}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {m.admin_page_next()}
        </Link>
      ) : null}
    </nav>
  )
}
