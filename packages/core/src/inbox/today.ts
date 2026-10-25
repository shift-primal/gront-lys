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

// "Senere" holds what is dated within this many Oslo days, or has no date (spec 0034, AC-4).
export const laterWindowDays = 90

// The annual plan's line in I dag (spec 0025, AC-15): the faglig leder's overdue lines, or a
// member's executions to confirm, as one row carrying the count and the year its link opens.
export type TodayPlan = {
  readonly kind: 'overdue' | 'confirm'
  readonly count: number
  readonly year: number | undefined
}

// "Ingen årsplan for <år>" (spec 0034, AC-3): in Senere until `graceOn`, in Neste after.
export type TodayMissingPlan = {
  readonly year: number
  readonly graceOn: string
}

// A red row of the readiness board in Neste (spec 0034, AC-1, AC-2): the school's own row (the
// change notice, spec 0038), a class, or a person, the faglig leder's own first. The edge adds the
// words and the link; core only ranks it.
export type TodayGap = {
  readonly key: string
  readonly subject: 'school' | 'class' | 'person' | 'own'
  readonly leader: boolean
  // An `own` row (issue 238): the viewer's own etterutdanning part, missing after the period
  // (counted as overdue) or due soon (counted as "Snart frist"). Board rows leave it out.
  readonly overdue?: boolean
}

// A dated row for Senere besides the cases (spec 0034, AC-4, AC-5): plan months, the lock date,
// next year's plan, a dated yellow gap. `always` keeps it whatever the window says (a gap shows
// for as long as the board shows it).
export type TodayLater = {
  readonly key: string
  readonly dueOn: string
  readonly always?: boolean
}

export type TodayExtras<G extends TodayGap, L extends TodayLater> = {
  readonly plan?: TodayPlan | undefined
  readonly gaps?: readonly G[] | undefined
  readonly missingPlan?: TodayMissingPlan | undefined
  readonly later?: readonly L[] | undefined
}

export type TodayRow<G extends TodayGap = TodayGap> =
  | { readonly kind: 'case'; readonly item: InboxItem }
  | { readonly kind: 'plan'; readonly plan: TodayPlan }
  | { readonly kind: 'gap'; readonly gap: G }
  | { readonly kind: 'missing_plan'; readonly missing: TodayMissingPlan }

export type TodayLaterRow<L extends TodayLater = TodayLater> =
  | { readonly kind: 'case'; readonly item: InboxItem }
  | { readonly kind: 'missing_plan'; readonly missing: TodayMissingPlan }
  | { readonly kind: 'dated'; readonly row: L }

export function inNeste(item: Pick<InboxItem, 'group'>): boolean {
  return nesteGroups.has(item.group)
}

// The missing plan is in Neste from the day after its grace day (AC-3).
function missingIsDue(missing: TodayMissingPlan, now: Date): boolean {
  return osloDay(now) > missing.graceOn
}

// The number beside I dag in the nav: the rows in Neste, on the same rule as the page, so the
// plan's row, the red gap rows and a missing plan past its grace day count too (`splitToday`,
// spec 0034 AC-6).
export function nesteCount(
  items: readonly Pick<InboxItem, 'group'>[],
  extras: Omit<TodayExtras<TodayGap, TodayLater>, 'later'> | undefined,
  now: Date,
): number {
  const { plan, gaps, missingPlan } = extras ?? {}
  return (
    items.filter(inNeste).length +
    (plan && plan.count > 0 ? 1 : 0) +
    (gaps?.length ?? 0) +
    (missingPlan && missingIsDue(missingPlan, now) ? 1 : 0)
  )
}

const isTea = (row: TodayRow<TodayGap>) =>
  row.kind === 'case' && row.item.kind === 'tea_deviation'

// Splits the inbox into I dag's two lists (spec 0032, AC-10; spec 0034, AC-2 to AC-5). Neste is
// the viewer's own approval rows (issue 238), the school's red row (spec 0038), the red class rows,
// the faglig leder's own red row, the other red person rows, the overdue TEA cases, the other
// overdue cases, the plan's overdue row, the missing plan past its grace day, then the rest of the cases in `inboxItems`' order and a member's executions to confirm last. Senere
// holds the planned and invited cases and the dated rows within the next 90 Oslo days (a dated row
// with `always` whatever its date), and the missing plan before its grace day, earliest first and
// undated last; `laterCount` is how many cases lie further out.
export function splitToday<G extends TodayGap, L extends TodayLater>(
  items: readonly InboxItem[],
  extras: TodayExtras<G, L> | undefined,
  now: Date,
): {
  readonly neste: readonly TodayRow<G>[]
  readonly senere: readonly TodayLaterRow<L>[]
  readonly laterCount: number
} {
  const { plan, gaps = [], missingPlan, later = [] } = extras ?? {}
  const cases = items
    .filter(inNeste)
    .map((item): TodayRow<G> => ({ kind: 'case', item }))
  const overdue = cases.filter(
    (r) => r.kind === 'case' && r.item.group === 'forfalt',
  )
  const rest = cases.filter(
    (r) => !(r.kind === 'case' && r.item.group === 'forfalt'),
  )
  const gapRows = (keep: (gap: G) => boolean) =>
    gaps.filter(keep).map((gap): TodayRow<G> => ({ kind: 'gap', gap }))
  const planRow: readonly TodayRow<G>[] =
    plan && plan.count > 0 ? [{ kind: 'plan', plan }] : []
  const missingDue = missingPlan && missingIsDue(missingPlan, now)
  const neste: readonly TodayRow<G>[] = [
    ...gapRows((g) => g.subject === 'own'),
    ...gapRows((g) => g.subject === 'school'),
    ...gapRows((g) => g.subject === 'class'),
    ...gapRows((g) => g.subject === 'person' && g.leader),
    ...gapRows((g) => g.subject === 'person' && !g.leader),
    ...overdue.filter(isTea),
    ...overdue.filter((r) => !isTea(r)),
    ...(plan?.kind === 'overdue' ? planRow : []),
    ...(missingPlan && missingDue
      ? [{ kind: 'missing_plan', missing: missingPlan } as const]
      : []),
    ...rest,
    ...(plan?.kind === 'overdue' ? [] : planRow),
  ]
  const within = (dueOn: string | undefined) =>
    dueOn === undefined || daysLeft(dueOn, now) <= laterWindowDays
  const waiting = items.filter((i) => !inNeste(i))
  const caseRows = waiting
    .filter((i) => within(i.dueOn))
    .map((item): TodayLaterRow<L> => ({ kind: 'case', item }))
  const datedRows = later
    .filter((row) => row.always || within(row.dueOn))
    .map((row): TodayLaterRow<L> => ({ kind: 'dated', row }))
  const missingRows: readonly TodayLaterRow<L>[] =
    missingPlan && !missingDue
      ? [{ kind: 'missing_plan', missing: missingPlan }]
      : []
  const senere = [...caseRows, ...datedRows, ...missingRows].sort((a, b) => {
    const x = laterDue(a)
    const y = laterDue(b)
    if (x === y) return 0
    if (x === undefined) return 1
    if (y === undefined) return -1
    return x < y ? -1 : 1
  })
  return {
    neste,
    senere,
    laterCount: waiting.length - caseRows.length,
  }
}

// A Senere row's date, for its order and its countdown.
export function laterDue(row: TodayLaterRow<TodayLater>): string | undefined {
  if (row.kind === 'case') return row.item.dueOn
  if (row.kind === 'missing_plan') return row.missing.graceOn
  return row.row.dueOn
}

export type TodayTone = 'ok' | 'warning' | 'danger'

// The status band at the top of I dag (spec 0032, AC-9), each count counted once: `overdue` is
// Neste's overdue cases (never a backfilled one, whose badge is not `overdue`) plus the leader's
// overdue plan lines; `soon` its cases due within a week; `waiting` the rest of Neste, a member's
// executions to confirm included. The tone is the worst of those and the readiness gaps, which
// come only for the roles that have them and are undefined when the read failed, so an error
// never turns the band red.
export function todayStatus(input: {
  readonly neste: readonly TodayRow<TodayGap>[]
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
    // A red gap row counts under none of the three: the band's readiness link and its tone carry
    // it (spec 0034, AC-7). A missing plan past its grace day is a deadline coming up (AC-3).
    if (row.kind === 'gap') {
      // The viewer's own part (issue 238) is a deadline of their own, not a board row.
      if (row.gap.subject === 'own') {
        if (row.gap.overdue) overdue += 1
        else soon += 1
      }
      continue
    }
    if (row.kind === 'missing_plan') {
      soon += 1
      continue
    }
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
