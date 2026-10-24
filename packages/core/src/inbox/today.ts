import { type CountdownView, countdownView } from '../cases/countdown.ts'
import { daysLeft } from '../cases/due.ts'
import { caseTypeOf } from '../cases/registry.ts'
import { meeting, minutesMissing } from '../cases/types/meeting.ts'
import { osloDay } from '../oslo.ts'
import type { InboxGroup, InboxItem } from './items.ts'

// The groups that ask something of the viewer now: I dag's "Neste" (spec 0032, AC-10). The rest
// (planlagt, invitert) wait in "Senere".
const nesteGroups: ReadonlySet<InboxGroup> = new Set([
  'forfalt',
  'snart',
  'kontroll',
  'referat',
  'skriv',
  'venter',
])

// "Senere" holds what is dated within this many Oslo days, or has no date.
const laterWindowDays = 30

// The annual plan's line in I dag (spec 0025, AC-15): the faglig leder's overdue lines, or a
// member's executions to confirm, as one row carrying the count and the year its link opens.
export type TodayPlan = {
  readonly kind: 'overdue' | 'confirm'
  readonly count: number
  readonly year: number | undefined
}

export type TodayRow =
  | { readonly kind: 'case'; readonly item: InboxItem }
  | { readonly kind: 'plan'; readonly plan: TodayPlan }

export function inNeste(item: Pick<InboxItem, 'group'>): boolean {
  return nesteGroups.has(item.group)
}

// The number beside I dag in the nav: the rows in Neste, on the same rule as the page, so the plan's
// one row counts too when it has lines (`splitToday`).
export function nesteCount(
  items: readonly Pick<InboxItem, 'group'>[],
  plan?: Pick<TodayPlan, 'count'>,
): number {
  return items.filter(inNeste).length + (plan && plan.count > 0 ? 1 : 0)
}

// Splits the inbox into I dag's two lists (spec 0032, AC-10). Neste keeps `inboxItems`' order
// (group, then severity, due date, newest), with the plan row after the overdue cases when lines
// are overdue, else last. Senere holds the planned and invited items dated within the next 30 Oslo
// days or undated, earliest first and undated last; `laterCount` is how many lie further out.
export function splitToday(
  items: readonly InboxItem[],
  plan: TodayPlan | undefined,
  now: Date,
): {
  readonly neste: readonly TodayRow[]
  readonly senere: readonly InboxItem[]
  readonly laterCount: number
} {
  const cases = items
    .filter(inNeste)
    .map((item): TodayRow => ({ kind: 'case', item }))
  const planRow: readonly TodayRow[] =
    plan && plan.count > 0 ? [{ kind: 'plan', plan }] : []
  const overdueCases = cases.filter(
    (r) => r.kind === 'case' && r.item.group === 'forfalt',
  ).length
  const neste =
    plan?.kind === 'overdue'
      ? [
          ...cases.slice(0, overdueCases),
          ...planRow,
          ...cases.slice(overdueCases),
        ]
      : [...cases, ...planRow]
  const waiting = items.filter((i) => !inNeste(i))
  const within = waiting.filter(
    (i) => i.dueOn === undefined || daysLeft(i.dueOn, now) <= laterWindowDays,
  )
  const senere = [...within].sort((a, b) => {
    if (a.dueOn === b.dueOn) return 0
    if (a.dueOn === undefined) return 1
    if (b.dueOn === undefined) return -1
    return a.dueOn < b.dueOn ? -1 : 1
  })
  return { neste, senere, laterCount: waiting.length - within.length }
}

export type TodayTone = 'ok' | 'warning' | 'danger'

// The status band at the top of I dag (spec 0032, AC-9), each count counted once: `overdue` is
// Neste's overdue cases (never a backfilled one, whose badge is not `overdue`) plus the leader's
// overdue plan lines; `soon` its cases due within a week; `waiting` the rest of Neste, a member's
// executions to confirm included. The tone is the worst of those and the readiness gaps, which
// come only for the roles that have them and are undefined when the read failed, so an error
// never turns the band red.
export function todayStatus(input: {
  readonly neste: readonly TodayRow[]
  readonly now: Date
  readonly readiness:
    | { readonly red: number; readonly yellow: number }
    | undefined
}): {
  readonly tone: TodayTone
  readonly overdue: number
  readonly soon: number
  readonly waiting: number
  readonly gapsRed: number
  readonly gapsYellow: number
} {
  let overdue = 0
  let soon = 0
  let waiting = 0
  const { now } = input
  for (const row of input.neste) {
    if (row.kind === 'plan') {
      if (row.plan.kind === 'overdue') overdue += row.plan.count
      else waiting += row.plan.count
    } else {
      // Counted by the same countdown the row shows, so "Fire frister er passert" never names a
      // row that reads as a date (a held hospitering) or "referat mangler".
      const view = itemCountdown(row.item, now)
      if (view.kind === 'over') overdue += 1
      else if (row.item.badge.kind === 'due') soon += 1
      else waiting += 1
    }
  }
  const gapsRed = input.readiness?.red ?? 0
  const gapsYellow = input.readiness?.yellow ?? 0
  const tone: TodayTone =
    overdue > 0 || gapsRed > 0
      ? 'danger'
      : soon > 0 || gapsYellow > 0
        ? 'warning'
        : 'ok'
  return { tone, overdue, soon, waiting, gapsRed, gapsYellow }
}

// An I dag row's countdown (spec 0032, AC-13): the case's due date, with a meeting past its date
// and no minutes as "referat mangler" (spec 0020) and a hospitering or meeting in its writing
// step as its date, never late (`countdownView`'s `held`). The band counts from this too.
export function itemCountdown(
  item: Pick<InboxItem, 'kind' | 'stage' | 'dueOn' | 'badge'>,
  now: Date,
): CountdownView {
  return countdownView(
    {
      dueOn: item.dueOn,
      stage: item.stage,
      backfill: item.badge.kind === 'backfill',
      minutesMissing:
        item.kind === meeting.key &&
        minutesMissing({ stage: item.stage, dueOn: item.dueOn }, osloDay(now)),
      held:
        caseTypeOf(item.kind).dateKind === 'date' &&
        item.stage === 'in_progress',
    },
    now,
  )
}
