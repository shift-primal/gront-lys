import { type PeriodDates, periodDates, periodOf } from './period.ts'
import { isPlannedMember, type PlanLineRow, type PlanMember } from './plan.ts'
import type { PlanLineKind, PlanLineSource, PlanPurpose } from './values.ts'

// The lines "Lag årsplan" suggests (spec 0025, AC-2), all ticked: last year's lines moved one
// year, then one line for each teacher still without one. Suggestions ignore frequency rules
// (#149); the faglig leder adjusts them.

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

export function suggestLines(input: {
  readonly year: number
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
  const planned = input.members.filter(isPlannedMember)
  const plannedIds = new Set(planned.map((m) => m.id))
  const fromLastYear = input.lastYear.flatMap((line): SuggestedLine[] => {
    if (line.removedAt || !plannedIds.has(line.memberId)) return []
    const dates = moved(input.year, {
      start: line.periodStart,
      end: line.periodEnd,
    })
    if (!dates) return []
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
        periodStart: dates.start,
        periodEnd: dates.end,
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
    return [
      {
        key: `member:${m.id}`,
        memberId: m.id,
        kind: 'both',
        classCode: undefined,
        topic: isNew ? input.topics.newTeacher : input.topics.routine,
        periodStart: dates.start,
        periodEnd: dates.end,
        purpose: isNew ? 'new_teacher' : 'routine',
        source: isNew ? 'new_teacher' : 'by_hand',
      },
    ]
  })
  return [...fromLastYear, ...fresh]
}
