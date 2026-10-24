import { osloDay } from '../oslo.ts'
import {
  monthEnd,
  monthStart,
  type PeriodDates,
  periodDates,
  periodOf,
} from './period.ts'
import { isPlannedMember, type PlanLineRow, type PlanMember } from './plan.ts'
import type { PlanLineKind, PlanLineSource, PlanPurpose } from './values.ts'

// The lines "Lag årsplan" suggests (spec 0025, AC-2), all ticked: last year's lines moved one
// year, then one line for each teacher still without one, every one in a month still ahead
// (spec 0033, AC-2). Suggestions ignore frequency rules (#149); the faglig leder adjusts them.

export type SuggestedLine = {
  // Names the suggestion across the dialog and the server: `last_year:<line id>` or
  // `member:<member id>`, so the browser sends only which ones it kept.
  readonly key: string
  readonly memberId: string
  readonly kind: PlanLineKind
  readonly classCode: string | undefined
  readonly topic: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly purpose: PlanPurpose
  readonly source: PlanLineSource
}

// A teacher as the suggestions read them: their status and when they started.
export type SuggestionMember = PlanMember & {
  readonly employedFrom: string | undefined
}

// The words a suggested line's topic gets, from the UI's messages: core holds no text.
export type SuggestionTopics = {
  readonly newTeacher: string
  readonly routine: string
}

// Last year's months moved into `year`, the same months (a February keeps its last day).
function moved(year: number, line: PeriodDates): PeriodDates | undefined {
  return periodDates(year, periodOf(line))
}

// The month a new teacher's line is in (AC-2): the month after they started, never before
// January of the plan year and never after its December.
function newTeacherMonth(year: number, employedFrom: string): number {
  const startYear = Number(employedFrom.slice(0, 4))
  if (startYear < year) return 1
  if (startYear > year) return 12
  return Math.min(12, Number(employedFrom.slice(5, 7)) + 1)
}

// The first month a plan for `year` made now should plan (spec 0033, AC-1): January for a later
// year, the month after this one in the current year, December once December has come. None for
// a year already past.
export function firstMonthAhead(year: number, now: Date): number | undefined {
  const today = osloDay(now)
  const current = Number(today.slice(0, 4))
  if (year > current) return 1
  if (year < current) return undefined
  return Math.min(12, Number(today.slice(5, 7)) + 1)
}

// A suggested period moved so it ends in or after month `first` (spec 0033, AC-2): a half year
// stays as it is while it still ends ahead, else it becomes "2. halvår"; a month or a run of months
// that starts earlier starts at `first` instead, and becomes that one month if it ended before it.
function ahead(year: number, dates: PeriodDates, first: number): PeriodDates {
  const from = Number(dates.start.slice(5, 7))
  const to = Number(dates.end.slice(5, 7))
  if (periodOf(dates).kind === 'half') {
    if (to >= first) return dates
    return { start: monthStart(year, 7), end: monthEnd(year, 12) }
  }
  if (from >= first) return dates
  return {
    start: monthStart(year, first),
    end: monthEnd(year, Math.max(to, first)),
  }
}

export function suggestLines(input: {
  readonly year: number
  readonly now: Date
  // Last year's plan's lines, in the order the plan lists them; none without a plan.
  readonly lastYear: readonly Pick<
    PlanLineRow,
    | 'id'
    | 'memberId'
    | 'kind'
    | 'classCode'
    | 'topic'
    | 'periodStart'
    | 'periodEnd'
    | 'purpose'
    | 'removedAt'
  >[]
  // Every member in `planRoles`, in the order the dialog lists them (family name).
  readonly members: readonly SuggestionMember[]
  // The classes offered now.
  readonly offered: ReadonlySet<string>
  readonly topics: SuggestionTopics
}): readonly SuggestedLine[] {
  const first = firstMonthAhead(input.year, input.now) ?? 1
  const planned = input.members.filter(isPlannedMember)
  const plannedIds = new Set(planned.map((m) => m.id))
  const fromLastYear = input.lastYear.flatMap((line): SuggestedLine[] => {
    if (line.removedAt || !plannedIds.has(line.memberId)) return []
    const dates = moved(input.year, {
      start: line.periodStart,
      end: line.periodEnd,
    })
    if (!dates) return []
    const { start, end } = ahead(input.year, dates, first)
    return [
      {
        key: `last_year:${line.id}`,
        memberId: line.memberId,
        kind: line.kind,
        classCode:
          line.classCode !== undefined && input.offered.has(line.classCode)
            ? line.classCode
            : undefined,
        topic: line.topic,
        periodStart: start,
        periodEnd: end,
        purpose: line.purpose,
        source: 'last_year',
      },
    ]
  })
  const covered = new Set(fromLastYear.map((l) => l.memberId))
  const newcomerFrom = `${input.year - 1}-01-01`
  const fresh = planned.flatMap((m): SuggestedLine[] => {
    if (covered.has(m.id)) return []
    const isNew = m.employedFrom !== undefined && m.employedFrom >= newcomerFrom
    const dates = isNew
      ? periodDates(input.year, {
          kind: 'month',
          month: newTeacherMonth(input.year, m.employedFrom ?? ''),
        })
      : periodDates(input.year, { kind: 'half', half: 1 })
    if (!dates) return []
    const { start, end } = ahead(input.year, dates, first)
    return [
      {
        key: `member:${m.id}`,
        memberId: m.id,
        kind: 'both',
        classCode: undefined,
        topic: isNew ? input.topics.newTeacher : input.topics.routine,
        periodStart: start,
        periodEnd: end,
        purpose: isNew ? 'new_teacher' : 'routine',
        source: isNew ? 'new_teacher' : 'by_hand',
      },
    ]
  })
  return [...fromLastYear, ...fresh]
}
