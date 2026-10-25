import { osloDay } from '@gront-lys/core/oslo'
import { matchesStatus, type PlanStatusFilter } from '@gront-lys/core/planning'
import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { Badge } from '@gront-lys/ui/badge'
import { Button, buttonStyles } from '@gront-lys/ui/button'
import { Checkbox } from '@gront-lys/ui/checkbox'
import { cn } from '@gront-lys/ui/cn'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { Disclosure } from '@gront-lys/ui/disclosure'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { Field } from '@gront-lys/ui/field'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@gront-lys/ui/menu'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel, SectionLabel } from '@gront-lys/ui/panel'
import { Select } from '@gront-lys/ui/select'
import { TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { Timeline } from '@gront-lys/ui/timeline'
import { ToggleChip } from '@gront-lys/ui/toggle-chip'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { whenText } from '#/features/cases/labels'
import { draftKeys } from '#/features/drafts/keys'
import { useDraftReopen } from '#/features/drafts/use-draft-reopen'
import type { PrintNotice } from '#/features/print/notice'
import { PrintForm } from '#/features/print/print-form'
import { MAIN_ID } from '#/features/shell/skip-link'
import type {
  PlanExecutionView,
  PlanHistoryView,
  PlanLineView,
  PlanPageView,
} from './actions'
import {
  ClosePlanDialog,
  CreatePlanDialog,
  ExecutionDialog,
  LineDialog,
  LockDialog,
  MethodDialog,
  RedactPlanDialog,
  RemoveLineDialog,
  ReopenPlanDialog,
  WithdrawExecutionDialog,
} from './plan-dialogs'
import { type PlanSearch, planSearch } from './search'
import {
  day,
  doneLateText,
  executionsText,
  filterResultText,
  historyWords,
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
  | { readonly kind: 'change'; readonly line: PlanLineView }
  | { readonly kind: 'remove'; readonly line: PlanLineView }
  | { readonly kind: 'execution'; readonly line: PlanLineView }
  | {
      readonly kind: 'withdraw'
      readonly execution: PlanExecutionView
    }
  // The plan as it was when the dialog opened, so a stale answer is not saved over by the next
  // press with the version reloaded behind it.
  | { readonly kind: 'lock'; readonly plan: PlanHead }
  | { readonly kind: 'method'; readonly plan: PlanHead }
  | { readonly kind: 'close'; readonly plan: PlanHead }
  | { readonly kind: 'reopen'; readonly plan: PlanHead }

type PlanHead = NonNullable<PlanPageView['plan']>

// What a line can do from the page: each opens its dialog.
type LineActions = {
  readonly onRecord: (line: PlanLineView) => void
  readonly onChange: (line: PlanLineView) => void
  readonly onRemove: (line: PlanLineView) => void
  readonly onWithdraw: (execution: PlanExecutionView) => void
  readonly onRedact: (eventId: string) => void
}

// /s/<slug>/arsplan (spec 0025, AC-13), the faglig leder's view: the year switcher, the lock date
// and the method text with the plan's history, the counts, the "Lærer" and "Status" filters (in
// the URL, worked out here on the lines loaded), the lines grouped by teacher with their
// executions and "Historikk", "Uten linje" and "Fjernede linjer" (AC-5, AC-6). At 390px each
// line is a card of its own.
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
  // Closes only the dialog asking: "Lag årsplan" closes after its write has reloaded the page,
  // by when the `ny` fix may already have opened "Legg til linje" (AC-14).
  const closeFor = (kind: Open['kind']) => (isOpen: boolean) => {
    if (!isOpen) setOpen((o) => (o?.kind === kind ? undefined : o))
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
  // The history line "Fjern innhold" was pressed on (AC-5).
  const [redacting, setRedacting] = useState<string | undefined>()
  const { plan } = view
  const writable = plan !== undefined && !view.readOnly && !plan.closed
  const actions: LineActions = {
    onRecord: (line) => start({ kind: 'execution', line }),
    onChange: (line) => start({ kind: 'change', line }),
    onRemove: (line) => start({ kind: 'remove', line }),
    onWithdraw: (execution) => start({ kind: 'withdraw', execution }),
    onRedact: setRedacting,
  }
  // A dialog with a draft opens again after a reload, for the same line (spec 0040, AC-4).
  const allLines = [...view.teachers, ...view.removed].flatMap((t) => t.lines)
  useDraftReopen(
    draftKeys.planDialogs(view.year),
    ([kind, row]) => {
      const line = allLines.find((l) => l.id === row)
      const execution = allLines
        .flatMap((l) => l.executions)
        .find((e) => e.id === row)
      if (kind === 'create' && view.create) start({ kind: 'create' })
      else if (!writable && kind !== 'redact' && kind !== 'reopen') {
        return false
      } else if (kind === 'line') {
        start({ kind: 'line', memberId: row === 'none' ? undefined : row })
      } else if (kind === 'change' && line) start({ kind: 'change', line })
      else if (kind === 'remove' && line) start({ kind: 'remove', line })
      else if (kind === 'execution' && line) start({ kind: 'execution', line })
      else if (kind === 'withdraw' && execution) {
        start({ kind: 'withdraw', execution })
      } else if (
        (kind === 'lock' ||
          kind === 'method' ||
          kind === 'close' ||
          kind === 'reopen') &&
        plan
      ) {
        start({ kind, plan })
      } else if (kind === 'redact' && row) setRedacting(row)
      else return false
      return true
    },
    !view.readOnly,
  )
  // The readiness board's fix (AC-14): `?ny=<memberId>` opens "Legg til linje" for that teacher,
  // or "Lag årsplan" first when the year has no plan; once the plan is made, the line follows.
  // The parameter leaves the URL when the line dialog opens, so a reload does not open it again.
  const navigate = useNavigate()
  const ny = search.ny
  const hasPlan = plan !== undefined
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the fix or the plan changes, not on every render's new closures.
  useEffect(() => {
    if (ny === undefined) return
    if (hasPlan) {
      if (writable && view.members.some((p) => p.memberId === ny)) {
        start({ kind: 'line', memberId: ny })
      }
      void navigate({
        to: '/s/$schoolSlug/arsplan',
        params: { schoolSlug },
        search: (current) => ({ ...planSearch(current), ny: undefined }),
        replace: true,
      })
    } else if (view.create) {
      start({ kind: 'create' })
    }
  }, [ny, hasPlan])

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
          <PlanHeader
            schoolSlug={schoolSlug}
            view={view}
            notice={search.utskrift}
            writable={writable}
            onLock={() => start({ kind: 'lock', plan })}
            onMethod={() => start({ kind: 'method', plan })}
            onClose={() => start({ kind: 'close', plan })}
            onReopen={() => start({ kind: 'reopen', plan })}
            onRedact={setRedacting}
          />
          <Counts schoolSlug={schoolSlug} view={view} search={search} />
          <Lines
            schoolSlug={schoolSlug}
            view={view}
            search={search}
            writable={writable}
            actions={actions}
          />
          {view.withoutLine.length > 0 && search.laerer === undefined ? (
            <WithoutLine
              view={view}
              writable={writable}
              onAdd={(memberId) => start({ kind: 'line', memberId })}
            />
          ) : null}
          <Removed
            schoolSlug={schoolSlug}
            view={view}
            search={search}
            actions={actions}
          />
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
          fromMonth={view.create.fromMonth}
          onOpenChange={closeFor('create')}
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
      {open?.kind === 'change' && plan ? (
        <LineDialog
          key={key}
          schoolSlug={schoolSlug}
          view={view}
          planId={plan.id}
          locked={plan.locked}
          memberId={open.line.memberId}
          line={open.line}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      {open?.kind === 'remove' && plan ? (
        <RemoveLineDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          locked={plan.locked}
          line={open.line}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      {open?.kind === 'lock' ? (
        <LockDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          today={view.today}
          plan={open.plan}
          onOpenChange={close}
        />
      ) : null}
      {open?.kind === 'method' ? (
        <MethodDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          plan={open.plan}
          onOpenChange={close}
        />
      ) : null}
      {open?.kind === 'close' ? (
        <ClosePlanDialog
          key={key}
          schoolSlug={schoolSlug}
          view={view}
          plan={open.plan}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      {open?.kind === 'reopen' ? (
        <ReopenPlanDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          plan={open.plan}
          onOpenChange={close}
          onClosed={closed}
        />
      ) : null}
      <RedactPlanDialog
        schoolSlug={schoolSlug}
        year={view.year}
        eventId={redacting}
        onClose={() => setRedacting(undefined)}
      />
      {open?.kind === 'withdraw' ? (
        <WithdrawExecutionDialog
          key={key}
          schoolSlug={schoolSlug}
          year={view.year}
          execution={open.execution}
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

// The lock date with "Låst" or "Åpen for endringer til <dato>" and "Endre låsedato" while it is
// open (AC-4), the method text with "Endre", "Avslutt året" from 1 December or "Åpne året igjen"
// once it is closed (AC-16), "Last ned PDF" (spec 0036, AC-5), and the plan's own history (AC-5).
function PlanHeader({
  schoolSlug,
  view,
  notice,
  writable,
  onLock,
  onMethod,
  onClose,
  onReopen,
  onRedact,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly notice: PrintNotice | undefined
  readonly writable: boolean
  readonly onLock: () => void
  readonly onMethod: () => void
  readonly onClose: () => void
  readonly onReopen: () => void
  readonly onRedact: (eventId: string) => void
}) {
  const plan = view.plan
  if (!plan) return null
  return (
    <Panel className="flex flex-col gap-4">
      <DescriptionList
        items={[
          {
            term: m.plan_field_lock_on(),
            detail: (
              <span className="flex flex-col items-start gap-2">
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
                {writable && !plan.locked ? (
                  <Button variant="ghost" className="-ms-4" onClick={onLock}>
                    {m.plan_lock_change()}
                  </Button>
                ) : null}
              </span>
            ),
          },
          ...(plan.createdOn
            ? [{ term: m.plan_field_created(), detail: day(plan.createdOn) }]
            : []),
          {
            term: m.plan_field_method(),
            detail: (
              <span className="flex flex-col items-start gap-2">
                <span className="whitespace-pre-line break-words">
                  {plan.method ?? m.plan_method_none()}
                </span>
                {writable ? (
                  <Button
                    variant="ghost"
                    className="-ms-4"
                    aria-label={m.plan_method_change_label()}
                    onClick={onMethod}
                  >
                    {m.plan_method_change()}
                  </Button>
                ) : null}
              </span>
            ),
          },
        ]}
      />
      {plan.locked && !plan.closed ? (
        <p className="text-sm text-text-muted">{m.plan_lock_locked_note()}</p>
      ) : null}
      {plan.closed ? (
        <p className="text-sm text-text-muted">{m.plan_closed_note()}</p>
      ) : null}
      {plan.closable || plan.reopenable ? (
        <div>
          <Button
            variant="secondary"
            onClick={plan.closable ? onClose : onReopen}
          >
            {plan.closable ? m.plan_close() : m.plan_reopen()}
          </Button>
        </div>
      ) : null}
      {/* The plan alone by default, so it can go by email with no elevnummer (issue 236). */}
      <PrintForm
        action={`/s/${schoolSlug}/utskrift/arsplan`}
        fields={{ ar: String(view.year) }}
        notice={notice}
      >
        <Field
          label={m.print_plan_executions()}
          hint={m.print_plan_executions_hint()}
          layout="inline"
        >
          <Checkbox name="gjennomforinger" value="med" />
        </Field>
      </PrintForm>
      <History
        history={plan.history}
        view={view}
        summary={m.plan_history_plan()}
        onRedact={onRedact}
      />
    </Panel>
  )
}

// What "Historikk" needs from either view: the server's clock and the names and classes a
// history line may mention.
export type HistoryLookup = Pick<PlanPageView, 'now' | 'names' | 'classLabels'>

// "Historikk" (AC-5): who, when, what changed and why, oldest first, folded away until opened.
// "Fjern innhold" on each line that holds free text, for the faglig leder.
export function History({
  history,
  view,
  summary,
  onRedact,
}: {
  readonly history: readonly PlanHistoryView[]
  readonly view: HistoryLookup
  readonly summary: string
  readonly onRedact: (eventId: string) => void
}) {
  if (history.length === 0) return null
  return (
    <Disclosure summary={summary}>
      <div className="pt-2">
        <Timeline
          items={history.map((event) => {
            const [first, ...changes] = historyWords(event, view)
            return {
              id: event.id,
              meta: m.plan_event_meta({
                when: whenText(event.at, view.now),
                who: event.who,
              }),
              text: (
                <div className="flex flex-col gap-1">
                  <p className="whitespace-pre-wrap break-words">{first}</p>
                  {changes.length > 0 ? (
                    <ul className="flex flex-col gap-1">
                      {changes.map((change) => (
                        <li key={change} className="break-words">
                          {change}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {event.reason && !event.redaction ? (
                    <p className="whitespace-pre-wrap break-words text-text-muted">
                      {m.plan_event_reason({ reason: event.reason })}
                    </p>
                  ) : null}
                  {event.redaction ? (
                    <p className="text-text-muted">
                      {m.plan_redacted_by({
                        who: event.redaction.who,
                        when: whenText(event.redaction.at, view.now),
                        reason: event.redaction.reason,
                      })}
                    </p>
                  ) : null}
                  {event.redactable ? (
                    <div>
                      <Button
                        variant="ghost"
                        aria-label={m.plan_redact_for({ entry: first ?? '' })}
                        onClick={() => onRedact(event.id)}
                      >
                        {m.plan_redact()}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ),
            }
          })}
        />
      </div>
    </Disclosure>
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

// "Linjer <n>", "Gjennomført <n>", "Forsinket <n>" (AC-13) as chips: each shows the lines it
// counts, pressed while its filter is on, and a pressed one shows every line again. What each
// count leaves out is said once under them.
function Counts({
  schoolSlug,
  view,
  search,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly search: PlanSearch
}) {
  const go = useFilter(schoolSlug)
  const status = search.status
  const chips = [
    { key: undefined, label: m.plan_count_lines(), value: view.counts.lines },
    {
      key: 'gjennomfort' as const,
      label: m.plan_count_done(),
      value: view.counts.done,
    },
    {
      key: 'forsinket' as const,
      label: m.plan_count_overdue(),
      value: view.counts.overdue,
    },
    // The one status filter (AC-13): the chips hold every status the select used to.
    {
      key: 'ikke_gjennomfort' as const,
      label: statusFilterWords.ikke_gjennomfort(),
      value: view.teachers
        .flatMap((t) => t.lines)
        .filter((l) => matchesStatus(l.status, 'ikke_gjennomfort')).length,
    },
  ]
  return (
    <div className="flex flex-col gap-2">
      {/* biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not a fieldset of inputs */}
      <div
        role="group"
        aria-label={m.plan_counts_label()}
        className="flex flex-wrap gap-1.5"
      >
        {chips.map((chip) => (
          <ToggleChip
            key={chip.label}
            pressed={status === chip.key}
            count={chip.value}
            onPressedChange={() =>
              go({ status: status === chip.key ? undefined : chip.key })
            }
          >
            {chip.label}
          </ToggleChip>
        ))}
      </div>
      <p className="text-sm text-text-muted">{m.plan_counts_note()}</p>
    </div>
  )
}

function Lines({
  schoolSlug,
  view,
  search,
  writable,
  actions,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly search: PlanSearch
  readonly writable: boolean
  readonly actions: LineActions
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
  const shown = groups.reduce((n, g) => n + g.lines.length, 0)
  return (
    <section aria-labelledby="arsplan-linjer" className="flex flex-col gap-4">
      <SectionLabel id="arsplan-linjer" stacked>
        {m.plan_lines_heading()}
      </SectionLabel>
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
      </search>
      {/* A filter change reloads no page, so its result is said out loud (issue 167), also when
          the filter is cleared. */}
      <VisuallyHidden role="status">{filterResultText(shown)}</VisuallyHidden>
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
        // A heading per teacher, not a landmark per teacher (issue 167).
        groups.map((group) => (
          <div key={group.memberId} className="flex flex-col gap-2">
            <TeacherHeading name={group.name} />
            <ul
              aria-label={m.plan_teacher_lines({ name: group.name })}
              className="-mx-gutter divide-y divide-border border-y border-border bg-surface"
            >
              {group.lines.map((line) => (
                <Line
                  key={line.id}
                  schoolSlug={schoolSlug}
                  view={view}
                  line={line}
                  writable={writable}
                  actions={actions}
                />
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}

// One line (AC-3, AC-7, AC-12): when, what, class, topic, purpose and status, then what was
// carried out on it, what the faglig leder can do with it, and its "Historikk" (AC-5, AC-6).
function Line({
  schoolSlug,
  view,
  line,
  writable,
  actions,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly line: PlanLineView
  readonly writable: boolean
  readonly actions: LineActions
}) {
  const live = writable && line.status !== 'removed'
  const recordable = live && line.status !== 'left'
  const teacher = view.names[line.memberId] ?? m.plan_someone()
  return (
    <li className="flex flex-col gap-3 px-gutter py-4">
      <LineHead line={line} />
      <Executions
        schoolSlug={schoolSlug}
        executions={line.executions}
        status={(e) =>
          e.withdrawn ? null : (
            <p className="flex flex-wrap items-center gap-3 text-text-muted">
              {e.confirmedAt
                ? m.plan_confirmed_by({
                    name: teacher,
                    date: day(osloDay(e.confirmedAt)),
                  })
                : m.plan_not_confirmed()}
              {writable ? (
                <Button
                  variant="ghost"
                  aria-label={m.plan_withdraw_for({
                    date: day(e.doneOn),
                    method: methodWords[e.method](),
                  })}
                  onClick={() => actions.onWithdraw(e)}
                >
                  {m.plan_withdraw()}
                </Button>
              ) : null}
            </p>
          )
        }
      />
      {line.removedAt ? (
        <p className="text-sm text-text-muted">
          {m.plan_removed_on({ date: whenText(line.removedAt, view.now) })}
        </p>
      ) : null}
      {live ? (
        <div className="flex flex-wrap gap-3">
          {recordable ? (
            <Button
              variant="secondary"
              aria-label={m.plan_record_for({ topic: line.topic })}
              onClick={() => actions.onRecord(line)}
            >
              {m.plan_record()}
            </Button>
          ) : null}
          {/* One main action on the line; changing and removing it wait in its menu. */}
          <Menu>
            <MenuTrigger
              variant="secondary"
              aria-label={m.plan_line_actions_for({ topic: line.topic })}
            >
              {m.plan_line_actions()}
            </MenuTrigger>
            <MenuContent align="start">
              <MenuItem onClick={() => actions.onChange(line)}>
                {m.plan_change_line()}
              </MenuItem>
              {line.removable ? (
                <MenuItem onClick={() => actions.onRemove(line)}>
                  {m.plan_remove_line()}
                </MenuItem>
              ) : null}
            </MenuContent>
          </Menu>
        </div>
      ) : null}
      <History
        history={line.history}
        view={view}
        summary={m.plan_history_count({ count: line.history.length })}
        onRedact={actions.onRedact}
      />
    </li>
  )
}

// A teacher's name over their lines, with their initials.
function TeacherHeading({ name }: { readonly name: string }) {
  return (
    <h3 className="mt-3 flex items-center gap-2.5 font-semibold">
      <Avatar initials={initialsOf(name)} size="sm" />
      {name}
    </h3>
  )
}

// A line's head, the same for the faglig leder and "Min plan" (AC-11, AC-12): when, what, class
// and purpose, the topic and comment, why it was never carried out, and the status badge.
export function LineHead({
  line,
}: {
  readonly line: Pick<
    PlanLineView,
    | 'period'
    | 'kind'
    | 'classLabel'
    | 'purpose'
    | 'topic'
    | 'comment'
    | 'gapReason'
    | 'status'
    | 'daysLate'
    | 'addedLate'
    | 'doneLateOn'
  >
}) {
  const badge = statusBadge(
    line.status,
    line.daysLate,
    line.addedLate,
    line.doneLateOn !== undefined,
  )
  return (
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
        {line.doneLateOn ? (
          <p className="text-sm whitespace-pre-line break-words text-text-muted">
            {doneLateText(line.period, line.doneLateOn, line.gapReason)}
          </p>
        ) : null}
        {/* On a done line the reason shows only with its late dates above (issue 236); a
            reason kept from an earlier close is otherwise not shown once the line is done after
            a reopen, and the history still has it. */}
        {line.gapReason && line.status !== 'done' ? (
          <p className="text-sm whitespace-pre-line break-words">
            {m.plan_gap_reason({ reason: line.gapReason })}
          </p>
        ) : null}
      </div>
      <div className="shrink-0">
        <Badge tone={badge.tone}>{badge.text}</Badge>
      </div>
    </div>
  )
}

// "Gjennomført <n> ganger" and each execution (AC-7, AC-8): date, method, the hospitering it
// was counted from, the note, who performed it and who was present. A withdrawn one is struck
// through with its reason; `status` adds what the view shows of the confirm (AC-10).
export function Executions<E extends PlanExecutionView>({
  schoolSlug,
  executions,
  status,
}: {
  readonly schoolSlug: string
  readonly executions: readonly E[]
  readonly status: (execution: E) => ReactNode
}) {
  if (executions.length === 0) return null
  const counted = executions.filter((e) => !e.withdrawn).length
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold">{executionsText(counted)}</p>
      <ul className="flex flex-col gap-2">
        {executions.map((e) => (
          <li
            key={e.id}
            className="flex flex-col gap-1 border-l-2 border-border pl-3 text-sm"
          >
            <ExecutionBody schoolSlug={schoolSlug} execution={e} />
            {status(e)}
          </li>
        ))}
      </ul>
    </div>
  )
}

// One execution's record, as every view shows it.
export function ExecutionBody({
  schoolSlug,
  execution: e,
}: {
  readonly schoolSlug: string
  readonly execution: Omit<PlanExecutionView, 'confirmedAt'>
}) {
  return (
    <>
      <p className="flex flex-wrap items-center gap-2">
        <span className={cn('font-medium', e.withdrawn && 'line-through')}>
          {day(e.doneOn)}, {methodWords[e.method]()}
        </span>
        {e.hospitering ? (
          <Link
            to="/s/$schoolSlug/saker/$reference"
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
      {e.withdrawn ? (
        <p className="font-medium whitespace-pre-line break-words">
          {e.withdrawnReason
            ? m.plan_execution_withdrawn_reason({ reason: e.withdrawnReason })
            : m.plan_execution_withdrawn()}
        </p>
      ) : null}
    </>
  )
}

// "Fjernede linjer" (AC-6): removed lines with their history, never overdue, under the teacher
// filter, and hidden while a status other than "Alle" is chosen.
function Removed({
  schoolSlug,
  view,
  search,
  actions,
}: {
  readonly schoolSlug: string
  readonly view: PlanPageView
  readonly search: PlanSearch
  readonly actions: LineActions
}) {
  if (search.status !== undefined) return null
  const groups = view.removed.filter(
    (t) => search.laerer === undefined || t.memberId === search.laerer,
  )
  if (groups.length === 0) return null
  return (
    <section aria-labelledby="arsplan-fjernet" className="flex flex-col gap-4">
      <SectionLabel id="arsplan-fjernet" stacked>
        {m.plan_removed_heading()}
      </SectionLabel>
      {groups.map((group) => (
        <div key={group.memberId} className="flex flex-col gap-2">
          <TeacherHeading name={group.name} />
          <ul
            aria-label={m.plan_teacher_lines({ name: group.name })}
            className="-mx-gutter divide-y divide-border border-y border-border bg-surface"
          >
            {group.lines.map((line) => (
              <Line
                key={line.id}
                schoolSlug={schoolSlug}
                view={view}
                line={line}
                writable={false}
                actions={actions}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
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
      <SectionLabel id="arsplan-uten" stacked>
        {m.plan_without_heading()}
      </SectionLabel>
      <p className="text-text-muted">
        {view.year < Number(view.today.slice(0, 4))
          ? m.plan_without_lead_past({ year: String(view.year) })
          : m.plan_without_lead()}
      </p>
      <ListRows>
        {view.withoutLine.map((p) => (
          <ListRow
            key={p.memberId}
            lead={<Avatar initials={initialsOf(p.name)} size="sm" />}
            title={p.name}
            trail={
              writable && p.addable ? (
                <Button
                  variant="secondary"
                  aria-label={m.plan_add_line_for({ name: p.name })}
                  onClick={() => onAdd(p.memberId)}
                >
                  {m.plan_add_line()}
                </Button>
              ) : undefined
            }
          />
        ))}
      </ListRows>
    </section>
  )
}
