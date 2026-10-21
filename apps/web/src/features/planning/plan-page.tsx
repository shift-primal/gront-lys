import {
  matchesStatus,
  type PlanStatusFilter,
  planStatusFilters,
} from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Card } from '@gront-lys/ui/card'
import { cn } from '@gront-lys/ui/cn'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Select } from '@gront-lys/ui/select'
import { StatTile } from '@gront-lys/ui/stat-tile'
import { TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { MAIN_ID } from '#/features/shell/skip-link'
import type { PlanLineView, PlanPageView } from './actions'
import { CreatePlanDialog, ExecutionDialog, LineDialog } from './plan-dialogs'
import { type PlanSearch, planSearch } from './search'
import {
  day,
  executionsText,
  kindWords,
  methodWords,
  periodText,
  purposeWords,
  statusBadge,
  statusFilterWords,
} from './words'

type Open =
  | { readonly kind: 'create' }
  | { readonly kind: 'line'; readonly memberId: string | undefined }
  | { readonly kind: 'execution'; readonly line: PlanLineView }

// /s/<slug>/arsplan (spec 0025, AC-13), the faglig leder's view: the year switcher, the lock date
// and the method text, the counts, the "Lærer" and "Status" filters (in the URL, worked out here
// on the lines loaded), the lines grouped by teacher with their executions, and "Uten linje".
// At 390px each line is a card of its own.
export function PlanPage({
  schoolSlug,
  view,
  search,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly search: PlanSearch
}) {
  const [open, setOpen] = useState<Open | undefined>()
  // A new key per opening, so a dialog starts empty.
  const [key, setKey] = useState(0)
  const start = (next: Open) => {
    setKey((k) => k + 1)
    setOpen(next)
  }
  const close = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined)
  }
  // A dialog opened from a button the write then removes ("Lag årsplan", a teacher under "Uten
  // linje") has no control to return focus to, so focus goes to the page instead of nowhere.
  const closed = () => {
    if (document.activeElement === document.body) {
      document.getElementById(MAIN_ID)?.focus()
    }
  }
  const { plan } = view
  const writable = plan !== undefined && !view.readOnly && !plan.closed

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.plan_title()}
        lead={m.plan_lead()}
        actions={
          writable ? (
            <Button
              variant="secondary"
              onClick={() => start({ kind: 'line', memberId: undefined })}
            >
              <Icon icon={Plus} />
              {m.plan_add_line()}
            </Button>
          ) : undefined
        }
      />
      {view.years.length > 1 ? (
        <TabNav label={m.plan_years()}>
          {view.years.map((year) => (
            <Link
              key={year}
              to="/s/$schoolSlug/arsplan"
              params={{ schoolSlug }}
              search={{ ar: year }}
              // Marked here, not by the router: the current year's own URL may leave `ar` out.
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={year === view.year ? 'page' : undefined}
              className={tabLinkStyles}
            >
              {year}
            </Link>
          ))}
        </TabNav>
      ) : null}
      {view.readOnly ? (
        <InlineStatus tone="info">{m.plan_read_only()}</InlineStatus>
      ) : null}
      {plan ? (
        <>
          <PlanHeader view={view} />
          <Counts schoolSlug={schoolSlug} view={view} />
          <Lines
            schoolSlug={schoolSlug}
            view={view}
            search={search}
            writable={writable}
            onRecord={(line) => start({ kind: 'execution', line })}
          />
          {view.withoutLine.length > 0 && search.laerer === undefined ? (
            <WithoutLine
              view={view}
              writable={writable}
              onAdd={(memberId) => start({ kind: 'line', memberId })}
            />
          ) : null}
        </>
      ) : (
        <EmptyState
          heading={m.plan_none_heading({ year: view.year })}
          text={view.create ? m.plan_none_text() : m.plan_none_text_read()}
          action={
            view.create ? (
              <Button onClick={() => start({ kind: 'create' })}>
                {m.plan_create({ year: view.year })}
              </Button>
            ) : null
          }
        />
      )}
      {open?.kind === 'create' && view.create ? (
        <CreatePlanDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          lockOn={view.create.lockOn}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      {open?.kind === 'line' && plan ? (
        <LineDialog
          key={key}
          schoolSlug={schoolSlug}
          view={view}
          planId={plan.id}
          locked={plan.locked}
          memberId={open.memberId}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      {open?.kind === 'execution' ? (
        <ExecutionDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          today={view.today}
          line={open.line}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
    </div>
  )
}

// The lock date with "Låst" or "Åpen for endringer til <dato>", and the method text.
function PlanHeader({ view }: { readonly view: PlanPageView }) {
  const plan = view.plan
  if (!plan) return null
  return (
    <Card className="flex flex-col gap-4">
      <DescriptionList
        items={[
          {
            term: m.plan_field_lock_on(),
            detail: (
              <span className="flex flex-wrap items-center gap-2">
                {plan.closed || plan.locked ? day(plan.lockOn) : null}
                {plan.closed ? (
                  <Badge tone="neutral">{m.plan_closed()}</Badge>
                ) : plan.locked ? (
                  <Badge tone="info">{m.plan_locked()}</Badge>
                ) : (
                  <Badge tone="ok">
                    {m.plan_open_until({ date: day(plan.lockOn) })}
                  </Badge>
                )}
              </span>
            ),
          },
          {
            term: m.plan_field_method(),
            detail: (
              <span className="whitespace-pre-line break-words">
                {plan.method ?? m.plan_method_none()}
              </span>
            ),
          },
        ]}
      />
      {plan.locked && !plan.closed ? (
        <p className="text-sm text-text-muted">{m.plan_lock_locked_note()}</p>
      ) : null}
    </Card>
  )
}

// A filter change is a new URL built on the current one, a default left out of it.
function useFilter(schoolSlug: string) {
  const navigate = useNavigate()
  return (change: Partial<PlanSearch>) =>
    void navigate({
      to: '/s/$schoolSlug/arsplan',
      params: { schoolSlug },
      search: (current) => ({ ...planSearch(current), ...change }),
    })
}

// "<n> linjer", "<n> gjennomført", "<n> forsinket" (AC-13); each opens the lines it counts.
function Counts({
  schoolSlug,
  view,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
}) {
  const go = useFilter(schoolSlug)
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StatTile
        tone="neutral"
        label={m.plan_count_lines()}
        value={view.counts.lines}
        sub={m.plan_count_lines_sub()}
        onClick={() => go({ status: undefined })}
      />
      <StatTile
        tone="ok"
        label={m.plan_count_done()}
        value={view.counts.done}
        sub={m.plan_count_done_sub()}
        onClick={() => go({ status: 'gjennomfort' })}
      />
      <StatTile
        tone={view.counts.overdue > 0 ? 'danger' : 'neutral'}
        label={m.plan_count_overdue()}
        value={view.counts.overdue}
        sub={m.plan_count_overdue_sub()}
        onClick={() => go({ status: 'forsinket' })}
      />
    </div>
  )
}

function Lines({
  schoolSlug,
  view,
  search,
  writable,
  onRecord,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly search: PlanSearch
  readonly writable: boolean
  readonly onRecord: (line: PlanLineView) => void
}) {
  const go = useFilter(schoolSlug)
  const status: PlanStatusFilter = search.status ?? 'alle'
  const groups = view.teachers
    .filter((t) => search.laerer === undefined || t.memberId === search.laerer)
    .map((t) => ({
      ...t,
      lines: t.lines.filter((l) => matchesStatus(l.status, status)),
    }))
    .filter((t) => t.lines.length > 0)
  const people = [...view.teachers, ...view.withoutLine]
  const filtered = search.laerer !== undefined || status !== 'alle'
  return (
    <section aria-labelledby="arsplan-linjer" className="flex flex-col gap-4">
      <h2 id="arsplan-linjer" className="text-xl">
        {m.plan_lines_heading()}
      </h2>
      <search className="grid gap-4 sm:grid-cols-2">
        <Field label={m.plan_filter_teacher()}>
          <Select
            name="laerer"
            value={search.laerer ?? ''}
            onChange={(e) => go({ laerer: e.target.value || undefined })}
          >
            <option value="">{m.plan_filter_teacher_all()}</option>
            {people.map((p) => (
              <option key={p.memberId} value={p.memberId}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.plan_filter_status()}>
          <Select
            name="status"
            value={status}
            onChange={(e) => {
              const next = e.target.value as PlanStatusFilter
              go({ status: next === 'alle' ? undefined : next })
            }}
          >
            {planStatusFilters.map((s) => (
              <option key={s} value={s}>
                {statusFilterWords[s]()}
              </option>
            ))}
          </Select>
        </Field>
      </search>
      {groups.length === 0 ? (
        filtered ? (
          <EmptyState
            headingLevel={3}
            heading={m.plan_filter_empty_heading()}
            text={m.plan_filter_empty()}
            action={
              <Link
                to="/s/$schoolSlug/arsplan"
                params={{ schoolSlug }}
                search={{ ar: search.ar }}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'no-underline',
                )}
              >
                {m.plan_filter_reset()}
              </Link>
            }
          />
        ) : (
          <p className="text-text-muted">{m.plan_lines_empty()}</p>
        )
      ) : (
        groups.map((group) => (
          <section
            key={group.memberId}
            aria-label={m.plan_teacher_lines({ name: group.name })}
            className="flex flex-col gap-3"
          >
            <h3 className="text-lg">{group.name}</h3>
            <ul className="flex flex-col gap-3">
              {group.lines.map((line) => (
                <Line
                  key={line.id}
                  schoolSlug={schoolSlug}
                  line={line}
                  writable={writable}
                  onRecord={() => onRecord(line)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  )
}

// One line (AC-3, AC-7, AC-12): when, what, class, topic, purpose and status, then what was
// carried out on it.
function Line({
  schoolSlug,
  line,
  writable,
  onRecord,
}: {
  readonly schoolSlug: string
  readonly line: PlanLineView
  readonly writable: boolean
  readonly onRecord: () => void
}) {
  const badge = statusBadge(line.status, line.daysLate)
  const counted = line.executions.filter((e) => !e.withdrawn).length
  const recordable =
    writable && line.status !== 'left' && line.status !== 'removed'
  return (
    <li className="flex flex-col gap-3 rounded-control border border-border p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            <span>{periodText(line.period)}</span>
            <span aria-hidden="true">·</span>
            <span>{kindWords[line.kind]()}</span>
            {line.classLabel ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{line.classLabel}</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span>{purposeWords[line.purpose]()}</span>
          </p>
          <p className="font-medium break-words">{line.topic}</p>
          {line.comment ? (
            <p className="text-sm whitespace-pre-line break-words">
              {line.comment}
            </p>
          ) : null}
        </div>
        <div className="shrink-0">
          <Badge tone={badge.tone}>{badge.text}</Badge>
        </div>
      </div>
      {line.executions.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{executionsText(counted)}</p>
          <ul className="flex flex-col gap-2">
            {line.executions.map((e) => (
              <li
                key={e.id}
                className="flex flex-col gap-1 border-l-2 border-border pl-3 text-sm"
              >
                <p className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn('font-medium', e.withdrawn && 'line-through')}
                  >
                    {day(e.doneOn)}, {methodWords[e.method]()}
                  </span>
                  {e.withdrawn ? (
                    <Badge tone="neutral">{m.plan_execution_withdrawn()}</Badge>
                  ) : null}
                  {e.hospitering ? (
                    <Link
                      to="/s/$schoolSlug/sak/$reference"
                      params={{ schoolSlug, reference: e.hospitering }}
                    >
                      {e.hospitering}
                    </Link>
                  ) : null}
                </p>
                <p
                  className={cn(
                    'whitespace-pre-line break-words',
                    e.withdrawn && 'line-through',
                  )}
                >
                  {e.note}
                </p>
                <p className="text-text-muted">
                  {m.plan_execution_by({ name: e.performedBy })}
                </p>
                {e.coPresent ? (
                  <p className="text-text-muted">
                    {m.plan_execution_present({ name: e.coPresent })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {recordable ? (
        <div>
          <Button
            variant="secondary"
            aria-label={m.plan_record_for({ topic: line.topic })}
            onClick={onRecord}
          >
            {m.plan_record()}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

// "Uten linje" (AC-13): each teacher the plan names nowhere, with "Legg til linje" for them.
function WithoutLine({
  view,
  writable,
  onAdd,
}: {
  readonly view: PlanPageView
  readonly writable: boolean
  readonly onAdd: (memberId: string) => void
}) {
  return (
    <section aria-labelledby="arsplan-uten" className="flex flex-col gap-3">
      <h2 id="arsplan-uten" className="text-xl">
        {m.plan_without_heading()}
      </h2>
      <p className="text-text-muted">{m.plan_without_lead()}</p>
      <ul className="flex flex-col gap-3">
        {view.withoutLine.map((p) => (
          <li
            key={p.memberId}
            className="flex flex-col gap-2 rounded-control border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="font-medium">{p.name}</span>
            {writable ? (
              <Button
                variant="secondary"
                aria-label={m.plan_add_line_for({ name: p.name })}
                onClick={() => onAdd(p.memberId)}
              >
                {m.plan_add_line()}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
