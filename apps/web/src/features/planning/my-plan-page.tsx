import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Button } from '@gront-lys/ui/button'
import { DescriptionList } from '@gront-lys/ui/description-list'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { InlineStatus } from '@gront-lys/ui/inline-status'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Panel, SectionLabel } from '@gront-lys/ui/panel'
import { TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { toast } from '@gront-lys/ui/toast'
import { Link, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import type { MyExecutionView, MyPlanLineView, MyPlanView } from './actions'
import { ExecutionBody, Executions, History, LineHead } from './plan-page'
import { confirmPlanExecution } from './server'
import { day, methodWords, refusalText } from './words'

// "Min plan" (spec 0025, AC-11), what a teacher or deputy lead sees on /s/<slug>/arsplan: the
// year's lock date and method text, their own lines with what was carried out and its history,
// "Bekreft at dette stemmer" on each execution not yet confirmed (AC-10), and "Der du var med",
// the executions naming them present. Nothing else of the plan.
export function MyPlanPage({
  schoolSlug,
  view,
}: {
  readonly schoolSlug: string
  readonly view: MyPlanView
}) {
  const { plan } = view
  const nothing = () => {}
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.plan_mine_title()} lead={m.plan_mine_lead()} />
      {view.years.length > 1 ? (
        <TabNav label={m.plan_years()}>
          {view.years.map((year) => (
            <Link
              key={year}
              to="/s/$schoolSlug/arsplan"
              params={{ schoolSlug }}
              search={{ ar: year }}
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
        <Panel>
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
        </Panel>
      ) : null}
      {view.lines.length === 0 ? (
        <EmptyState
          heading={m.plan_mine_none({ year: view.year })}
          text={m.plan_mine_none_text()}
          action={null}
        />
      ) : (
        <section
          aria-labelledby="min-plan-linjer"
          className="flex flex-col gap-3"
        >
          <SectionLabel id="min-plan-linjer" stacked>
            {m.plan_mine_lines_heading()}
          </SectionLabel>
          <ul className="-mx-gutter divide-y divide-border border-y border-border bg-surface">
            {view.lines.map((line) => (
              <MyLine
                key={line.id}
                schoolSlug={schoolSlug}
                view={view}
                line={line}
                onRedact={nothing}
              />
            ))}
          </ul>
        </section>
      )}
      {view.present.length > 0 ? (
        <section aria-labelledby="min-plan-med" className="flex flex-col gap-3">
          <SectionLabel id="min-plan-med" stacked>
            {m.plan_present_heading()}
          </SectionLabel>
          <p className="text-text-muted">{m.plan_present_lead()}</p>
          <ul className="-mx-gutter divide-y divide-border border-y border-border bg-surface">
            {view.present.map((e) => (
              <li
                key={e.id}
                className="flex flex-col gap-1 px-gutter py-4 text-sm"
              >
                <p className="font-medium break-words">
                  {m.plan_present_line({ teacher: e.teacher, topic: e.topic })}
                </p>
                <ExecutionBody schoolSlug={schoolSlug} execution={e} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function MyLine({
  schoolSlug,
  view,
  line,
  onRedact,
}: {
  readonly schoolSlug: string
  readonly view: MyPlanView
  readonly line: MyPlanLineView
  readonly onRedact: (eventId: string) => void
}) {
  return (
    <li className="flex flex-col gap-3 px-gutter py-4">
      <LineHead line={line} />
      <Executions
        schoolSlug={schoolSlug}
        executions={line.executions}
        status={(e) => (
          <ConfirmStatus schoolSlug={schoolSlug} year={view.year} e={e} />
        )}
      />
      <History
        history={line.history}
        view={view}
        summary={m.plan_history_count({ count: line.history.length })}
        onRedact={onRedact}
      />
    </li>
  )
}

// What the teacher sees of the confirm (AC-10): when they confirmed, or "Bekreft at dette
// stemmer" while it is offered. A withdrawn execution is never confirmed.
function ConfirmStatus({
  schoolSlug,
  year,
  e,
}: {
  readonly schoolSlug: string
  readonly year: number
  readonly e: MyExecutionView
}) {
  const router = useRouter()
  const [failure, setFailure] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  if (e.withdrawn) return null
  if (e.confirmedAt) {
    return (
      <p className="text-text-muted">
        {m.plan_confirmed_you({ date: day(osloDay(e.confirmedAt)) })}
      </p>
    )
  }
  if (!e.confirmable) {
    return <p className="text-text-muted">{m.plan_not_confirmed()}</p>
  }
  async function confirm() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setFailure(undefined)
    try {
      const answer = await confirmPlanExecution({
        data: {
          slug: schoolSlug,
          executionId: e.id,
          expectedVersion: e.version,
        },
      }).catch(() => undefined)
      if (!answer) {
        setFailure(m.admin_failed())
        return
      }
      if (!answer.ok) {
        setFailure(refusalText(answer.error, year))
        void router.invalidate()
        return
      }
      await router.invalidate()
      toast({ title: m.plan_confirm_done() })
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        disabled={busy}
        aria-label={m.plan_confirm_for({
          date: day(e.doneOn),
          method: methodWords[e.method](),
        })}
        onClick={() => void confirm()}
      >
        {m.plan_confirm()}
      </Button>
      <InlineStatus tone="danger">{failure}</InlineStatus>
    </div>
  )
}
