import { daysLeft } from './due.ts'
import type { CaseStage } from './values.ts'

// What a row's countdown says (spec 0032, AC-13), counted in Oslo days. The UI words each kind.
export type CountdownKind =
  | 'over'
  | 'today'
  | 'tomorrow'
  | 'days'
  | 'date'
  | 'none'
  | 'closed'
  | 'cancelled'
  | 'backfill'
  | 'minutes_missing'

export type CountdownView = {
  readonly tone: 'neutral' | 'warning' | 'danger' | 'muted'
  readonly kind: CountdownKind
  // Days late for `over`, days left for `days`.
  readonly days?: number
  // The due date for `date` (14 days or more ahead).
  readonly date?: string
}

// Within this many days a countdown takes the warning colour.
const warnDays = 7
// From this many days on, the countdown shows the date instead of a number.
const dateFromDays = 14

// A case's due date as a countdown. Closed and cancelled read as such, muted; an open meeting past
// its date with no minutes reads "referat mangler" (spec 0020's `minutesMissing`); a backfilled
// TEA case past its date reads "etterregistrert", never red (spec 0021, AC-5); a dated event that
// has taken place (`held`: a hospitering or meeting in its writing step) is past its date by
// design, so it reads as that date, never late. `dateKind` is only the prefix's business ("frist"
// or "dato"), so it rides along for the caller.
export function countdownView(
  c: {
    readonly dueOn?: string
    readonly stage: CaseStage
    readonly backfill?: boolean
    readonly minutesMissing?: boolean
    readonly held?: boolean
  },
  now: Date,
): CountdownView {
  if (c.stage === 'closed') return { tone: 'muted', kind: 'closed' }
  if (c.stage === 'cancelled') return { tone: 'muted', kind: 'cancelled' }
  if (c.minutesMissing) return { tone: 'warning', kind: 'minutes_missing' }
  if (c.dueOn === undefined) return { tone: 'muted', kind: 'none' }
  if (c.held) return { tone: 'neutral', kind: 'date', date: c.dueOn }
  const left = daysLeft(c.dueOn, now)
  if (left < 0) {
    return c.backfill
      ? { tone: 'muted', kind: 'backfill' }
      : { tone: 'danger', kind: 'over', days: -left }
  }
  const tone = left <= warnDays ? 'warning' : 'neutral'
  if (left === 0) return { tone, kind: 'today' }
  if (left === 1) return { tone, kind: 'tomorrow' }
  if (left < dateFromDays) return { tone, kind: 'days', days: left }
  return { tone, kind: 'date', date: c.dueOn }
}
