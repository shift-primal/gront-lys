import {
  type InboxItem,
  itemCountdown,
  splitToday,
  type TodayLaterRow,
  type TodayMissingPlan,
  type TodayPlan,
  type TodayRow,
  todayStatus,
} from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import { Avatar, initialsOf } from '@gront-lys/ui/avatar'
import { Badge } from '@gront-lys/ui/badge'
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
  DayCountdown,
  kindOf,
} from '#/features/cases/case-row'
import type { PlanSummaryView } from '#/features/planning/actions'
import type {
  ReadinessSummaryView,
  TodayGapTarget,
  TodayGapView,
} from '#/features/readiness/actions'
import { gapText } from '#/features/readiness/words'
import type {
  MyApprovalView,
  OwnApprovalView,
} from '#/features/teachers/my-approval'
import { day, partWord } from '#/features/teachers/words'
import {
  type TodayGapRowView,
  type TodayLaterView,
  todayExtras,
} from './today-rows'
import { bandWords } from './today-words'
import { reasonWords } from './words'

// I dag (spec 0032, AC-9, AC-10; spec 0034): the status band, then "Neste", what asks something of
// the viewer now, most urgent first (the readiness board's red rows on top), then "Senere" folded,
// what is coming within the next 90 days: cases, the plan's months and dates, dated gaps.
export function TodayPage({
  schoolSlug,
  items,
  plan,
  readiness,
  own,
  now,
  selected,
}: {
  readonly schoolSlug: string
  readonly items: readonly InboxItem[]
  readonly plan: PlanSummaryView | undefined
  // Only for the roles that get it; undefined when it failed, so the band uses the items alone.
  readonly readiness: ReadinessSummaryView | undefined
  // A teacher's or deputy's own approval rows (issue 238); undefined for the other roles.
  readonly own?: MyApprovalView | undefined
  readonly now: Date
  // The record open beside I dag (spec 0032, AC-16): its row is marked, and the record holds the
  // page's `h1`.
  readonly selected?: string | undefined
}) {
  const { neste, senere, laterCount } = splitToday(
    items,
    todayExtras(plan, readiness, own),
    now,
  )
  const shown = useLeavingRows(neste, rowKey)
  const status = todayStatus({ neste, readiness: readiness?.counts, now })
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
                {senere.map((row) => (
                  <LaterListRow
                    key={laterKey(row)}
                    row={row}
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

const rowKey = (row: TodayRow<TodayGapRowView>) =>
  row.kind === 'case'
    ? row.item.caseId
    : row.kind === 'gap'
      ? row.gap.key
      : row.kind

const laterKey = (row: TodayLaterRow<TodayLaterView>) =>
  row.kind === 'case'
    ? row.item.caseId
    : row.kind === 'dated'
      ? row.row.key
      : row.kind

function TodayListRow({
  row,
  schoolSlug,
  now,
  selected,
  leaving = false,
}: {
  readonly row: TodayRow<TodayGapRowView>
  readonly schoolSlug: string
  readonly now: Date
  readonly selected: string | undefined
  readonly leaving?: boolean
}) {
  if (row.kind === 'plan')
    return <PlanRow plan={row.plan} schoolSlug={schoolSlug} />
  if (row.kind === 'gap')
    return row.gap.subject === 'own' ? (
      <OwnRow
        row={row.gap}
        schoolSlug={schoolSlug}
        now={now}
        leaving={leaving}
      />
    ) : (
      <GapRow gap={row.gap} schoolSlug={schoolSlug} leaving={leaving} />
    )
  if (row.kind === 'missing_plan')
    return (
      <MissingPlanRow
        missing={row.missing}
        schoolSlug={schoolSlug}
        trail={<Badge tone="warning">{m.today_missing_plan_fix()}</Badge>}
      />
    )
  return (
    <CaseListRow
      item={row.item}
      schoolSlug={schoolSlug}
      now={now}
      selected={selected}
      leaving={leaving}
    />
  )
}

// A Senere row (spec 0034, AC-4, AC-5): a case, the missing plan before its grace day, or a dated
// row, each with its date as the countdown.
function LaterListRow({
  row,
  schoolSlug,
  now,
  selected,
}: {
  readonly row: TodayLaterRow<TodayLaterView>
  readonly schoolSlug: string
  readonly now: Date
  readonly selected: string | undefined
}) {
  if (row.kind === 'case')
    return (
      <CaseListRow
        item={row.item}
        schoolSlug={schoolSlug}
        now={now}
        selected={selected}
      />
    )
  if (row.kind === 'missing_plan')
    return (
      <MissingPlanRow
        missing={row.missing}
        schoolSlug={schoolSlug}
        trail={<DayCountdown dueOn={row.missing.graceOn} now={now} />}
      />
    )
  return <DatedRow row={row.row} schoolSlug={schoolSlug} now={now} />
}

function CaseListRow({
  item,
  schoolSlug,
  now,
  selected,
  leaving = false,
}: {
  readonly item: InboxItem
  readonly schoolSlug: string
  readonly now: Date
  readonly selected: string | undefined
  readonly leaving?: boolean
}) {
  const view = itemCountdown(item, now)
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

// Where a row about the readiness board leads (spec 0034, AC-1): a person's card at the gap's
// section, Klasser, or the change notice (spec 0038).
function gapLink(target: TodayGapTarget, schoolSlug: string) {
  if (target.kind === 'change_notice') {
    return (
      <Link to="/s/$schoolSlug/skole/endringsmelding" params={{ schoolSlug }} />
    )
  }
  return target.kind === 'card' ? (
    <Link
      to="/s/$schoolSlug/laerere/$memberId"
      params={{ schoolSlug, memberId: target.memberId }}
      hash={target.section}
    />
  ) : (
    <Link to="/s/$schoolSlug/laerere/klasser" params={{ schoolSlug }} />
  )
}

// The lead of a row about the board: the person's initials, or the class code.
function gapLead(row: Pick<TodayGapView, 'title' | 'code'>) {
  return <Avatar initials={row.code ?? initialsOf(row.title)} size="sm" />
}

// A red row of the readiness board (spec 0034, AC-1): the class or the person, its worst gap's
// words and how many more it has, and "Må fikses".
function GapRow({
  gap,
  schoolSlug,
  leaving,
}: {
  readonly gap: TodayGapView
  readonly schoolSlug: string
  readonly leaving: boolean
}) {
  const text = gapText(gap.gap)
  return (
    <ListRow
      render={gapLink(gap.target, schoolSlug)}
      lead={gapLead(gap)}
      title={gap.title}
      detail={gap.more > 0 ? m.today_gap_more({ text, count: gap.more }) : text}
      trail={<Badge tone="danger">{m.today_gap_fix()}</Badge>}
      leaving={leaving}
    />
  )
}

// The viewer's own etterutdanning part or health certificate (issue 238): what is missing and by
// when, and which classes it keeps, leading to "Godkjenning og etterutdanning" on their own card. A
// part missing after the period says "Må fikses"; the rest count down to the period end.
function OwnRow({
  row,
  schoolSlug,
  now,
  leaving = false,
}: {
  readonly row: OwnApprovalView
  readonly schoolSlug: string
  readonly now: Date
  readonly leaving?: boolean
}) {
  const date = day(row.dueOn)
  const part = row.part ? partWord(row.part) : ''
  const classes = new Intl.ListFormat('nb', { type: 'conjunction' }).format(
    row.classCodes,
  )
  const detail =
    row.gapKind === 'health_due'
      ? m.readiness_gap_health_due({ date })
      : row.gapKind === 'continuing_education_missing'
        ? m.today_own_part_missing({ date })
        : row.part === 'general' || row.classCodes.length === 0
          ? m.today_own_part_due_all({ date })
          : m.today_own_part_due({ classes, date })
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/mitt-laererkort"
          params={{ schoolSlug }}
          hash="godkjenning"
        />
      }
      lead={<Avatar initials={initialsOf(row.name)} size="sm" />}
      title={
        row.gapKind === 'health_due'
          ? m.today_own_health()
          : m.today_own_part({ part })
      }
      detail={detail}
      trail={
        row.overdue ? (
          <Badge tone="danger">{m.today_gap_fix()}</Badge>
        ) : (
          <DayCountdown dueOn={row.dueOn} now={now} />
        )
      }
      leaving={leaving}
    />
  )
}

// "Ingen årsplan for <år>" (spec 0034, AC-3): in Senere with its grace day, in Neste after it.
function MissingPlanRow({
  missing,
  schoolSlug,
  trail,
}: {
  readonly missing: TodayMissingPlan
  readonly schoolSlug: string
  readonly trail: ReactNode
}) {
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={{ ar: missing.year }}
        />
      }
      reference={m.kind_plan_code()}
      lead={<KindBadge kind="plan" code={m.kind_plan_code()} />}
      title={m.today_missing_plan({ year: missing.year })}
      detail={m.today_missing_plan_meta()}
      trail={trail}
    />
  )
}

// A dated Senere row besides the cases (spec 0034, AC-4, AC-5).
function DatedRow({
  row,
  schoolSlug,
  now,
}: {
  readonly row: TodayLaterView
  readonly schoolSlug: string
  readonly now: Date
}) {
  if (row.kind === 'own')
    return <OwnRow row={row} schoolSlug={schoolSlug} now={now} />
  if (row.kind === 'gap')
    return (
      <ListRow
        render={gapLink(row.target, schoolSlug)}
        lead={gapLead(row)}
        title={row.title}
        detail={gapText(row.gap)}
        trail={<DayCountdown dueOn={row.dueOn} now={now} />}
      />
    )
  const date = day(row.dueOn)
  const title =
    row.kind === 'plan_month'
      ? planMonthTitle(row.count, row.mine, date)
      : row.kind === 'plan_lock'
        ? m.today_plan_lock({ year: row.year, date })
        : row.from
          ? m.today_plan_next_from({ year: row.year, date })
          : m.today_plan_next_make({ year: row.year })
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={
            row.kind === 'plan_month' && !row.mine
              ? { ar: row.year, status: 'ikke_gjennomfort' }
              : { ar: row.year }
          }
        />
      }
      reference={m.kind_plan_code()}
      lead={<KindBadge kind="plan" code={m.kind_plan_code()} />}
      title={title}
      meta={row.kind === 'plan_lock' ? m.today_plan_lock_meta() : undefined}
      trail={
        <DayCountdown
          dueOn={row.dueOn}
          now={now}
          dateKind={row.kind === 'plan_next' && row.from ? 'date' : 'deadline'}
        />
      }
    />
  )
}

function planMonthTitle(count: number, mine: boolean, date: string): string {
  if (mine)
    return count === 1
      ? m.today_plan_month_mine_one({ date })
      : m.today_plan_month_mine({ count, date })
  return count === 1
    ? m.today_plan_month_one({ date })
    : m.today_plan_month({ count, date })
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
