import { countdownView, meeting, minutesMissing } from '@gront-lys/core/cases'
import {
  type InboxItem,
  splitToday,
  type TodayPlan,
  type TodayRow,
  todayStatus,
} from '@gront-lys/core/inbox'
import { osloDay } from '@gront-lys/core/oslo'
import type { ReadinessCounts } from '@gront-lys/core/readiness'
import { m } from '@gront-lys/i18n/messages'
import { Fold } from '@gront-lys/ui/fold'
import { Icon } from '@gront-lys/ui/icon'
import { ChevronRight } from '@gront-lys/ui/icons'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows, useLeavingRows } from '@gront-lys/ui/list-row'
import { PAGE_TITLE_ID } from '@gront-lys/ui/page-header'
import { SectionLabel } from '@gront-lys/ui/panel'
import { StatusBand } from '@gront-lys/ui/status-band'
import { Link } from '@tanstack/react-router'
import { Fragment, type ReactNode } from 'react'
import {
  badgeCode,
  CaseCountdown,
  heldEvent,
  kindOf,
} from '#/features/cases/case-row'
import { bandWords } from './today-words'
import { reasonWords } from './words'

// I dag (spec 0032, AC-9, AC-10): the status band, then "Neste", what asks something of the viewer
// now, most urgent first, then "Senere" folded, what is planned within the next 30 days.
export function TodayPage({
  schoolSlug,
  items,
  plan,
  readiness,
  now,
  selected,
}: {
  readonly schoolSlug: string
  readonly items: readonly InboxItem[]
  readonly plan: TodayPlan | undefined
  // Only for the roles that get it; undefined when it failed, so the band uses the items alone.
  readonly readiness: ReadinessCounts | undefined
  readonly now: Date
  // The record open beside I dag (spec 0032, AC-16): its row is marked, and the record holds the
  // page's `h1`.
  readonly selected?: string | undefined
}) {
  const { neste, senere, laterCount } = splitToday(items, plan, now)
  const shown = useLeavingRows(neste, rowKey)
  const status = todayStatus({ neste, readiness })
  const band = bandWords(status)
  const nesteId = 'today-neste'
  return (
    <div>
      {selected === undefined ? (
        <h1 id={PAGE_TITLE_ID} className="sr-only">
          {m.today_title()}
        </h1>
      ) : (
        <h2 className="sr-only">{m.today_title()}</h2>
      )}
      <div className="-mt-5">
        <StatusBand
          tone={status.tone}
          stateLabel={band.state}
          lead={band.lead}
          counts={bandCounts([
            [m.today_count_overdue(), status.overdue],
            [m.today_count_soon(), status.soon],
            // "Andre" only beside the deadlines; alone, the rest is simply what waits on you.
            [
              status.overdue + status.soon > 0
                ? m.today_count_waiting()
                : m.today_count_waiting_alone(),
              status.waiting,
            ],
          ])}
          action={
            band.gaps ? (
              <Link
                to="/s/$schoolSlug/laerere/klasser"
                params={{ schoolSlug }}
                className="inline-flex min-h-11 items-center font-semibold lg:min-h-8"
              >
                {band.gaps}
              </Link>
            ) : undefined
          }
        />
      </div>
      <section aria-labelledby={nesteId}>
        <SectionLabel
          id={nesteId}
          aside={
            neste.length > 0
              ? m.today_neste_count({ count: neste.length })
              : undefined
          }
        >
          {m.today_neste()}
        </SectionLabel>
        <ListRows>
          {neste.length === 0 ? (
            <ListRow title={m.today_neste_empty()} />
          ) : (
            shown.map(({ row, key, leaving }) => (
              <TodayListRow
                key={key}
                row={row}
                schoolSlug={schoolSlug}
                now={now}
                selected={selected}
                leaving={leaving}
              />
            ))
          )}
        </ListRows>
      </section>
      {senere.length > 0 || laterCount > 0 ? (
        <div className="mt-6">
          <Fold
            title={m.today_senere()}
            meta={
              laterCount > 0
                ? m.today_senere_meta_more({
                    count: senere.length,
                    more: laterCount,
                  })
                : m.today_senere_meta({ count: senere.length })
            }
          >
            {senere.length > 0 ? (
              <ListRows nested>
                {senere.map((item) => (
                  <TodayListRow
                    key={item.caseId}
                    row={{ kind: 'case', item }}
                    schoolSlug={schoolSlug}
                    now={now}
                    selected={selected}
                  />
                ))}
              </ListRows>
            ) : null}
            {laterCount > 0 ? (
              <p className="px-gutter pt-4">
                <Link
                  to="/s/$schoolSlug/saker"
                  params={{ schoolSlug }}
                  className="inline-flex min-h-11 items-center font-semibold lg:min-h-8"
                >
                  {m.today_senere_more({ count: laterCount })}
                </Link>
              </p>
            ) : null}
          </Fold>
        </div>
      ) : null}
    </div>
  )
}

const rowKey = (row: TodayRow) =>
  row.kind === 'case' ? row.item.caseId : 'plan'

function TodayListRow({
  row,
  schoolSlug,
  now,
  selected,
  leaving = false,
}: {
  readonly row: TodayRow
  readonly schoolSlug: string
  readonly now: Date
  readonly selected: string | undefined
  readonly leaving?: boolean
}) {
  if (row.kind === 'plan')
    return <PlanRow plan={row.plan} schoolSlug={schoolSlug} />
  const { item } = row
  const view = countdownView(
    {
      dueOn: item.dueOn,
      stage: item.stage,
      backfill: item.badge.kind === 'backfill',
      // An open meeting past its date with no minutes yet (spec 0020's `minutesMissing`).
      minutesMissing:
        item.kind === meeting.key &&
        minutesMissing({ stage: item.stage, dueOn: item.dueOn }, osloDay(now)),
      held: heldEvent(item.kind, item.stage),
    },
    now,
  )
  const meta = reasonWords(item.reason, now, item.kind)
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/saker/$reference"
          params={{ schoolSlug, reference: item.reference }}
          search={{ fra: 'i-dag' }}
        />
      }
      reference={item.reference}
      lead={
        <KindBadge kind={kindOf(item.kind)} code={badgeCode(item.reference)} />
      }
      title={item.title}
      meta={meta}
      trail={<CaseCountdown view={view} type={item.kind} />}
      selected={item.reference === selected}
      leaving={leaving}
    />
  )
}

// The annual plan's one row (spec 0025, AC-15): the overdue lines or the executions to confirm,
// leading to the year and filter they sit in.
function PlanRow({
  plan,
  schoolSlug,
}: {
  readonly plan: TodayPlan
  readonly schoolSlug: string
}) {
  const one = plan.count === 1
  const overdue = plan.kind === 'overdue'
  const title = overdue
    ? one
      ? m.plan_summary_overdue_one()
      : m.plan_summary_overdue({ count: plan.count })
    : one
      ? m.plan_summary_confirm_one()
      : m.plan_summary_confirm({ count: plan.count })
  const meta = overdue
    ? m.plan_summary_overdue_link()
    : m.plan_summary_confirm_link()
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={
            overdue ? { ar: plan.year, status: 'forsinket' } : { ar: plan.year }
          }
        />
      }
      reference={m.kind_plan_code()}
      lead={<KindBadge kind="plan" code={m.kind_plan_code()} />}
      title={title}
      meta={meta}
      trail={
        <span className="flex text-text-muted">
          <Icon icon={ChevronRight} />
        </span>
      }
    />
  )
}

// The band's counts line: only the counts that are not zero, so it never reads "Forfalt 0"; none
// at all leaves the line out.
function bandCounts(counts: readonly (readonly [string, number])[]): ReactNode {
  const shown = counts.filter(([, n]) => n > 0)
  if (shown.length === 0) return undefined
  return shown.map(([word, n], index) => (
    <Fragment key={word}>
      {index > 0 ? ' · ' : null}
      {word} <b className="font-semibold text-text">{n}</b>
    </Fragment>
  ))
}
