// When a line is due (spec 0025, AC-3): one month, a run of months, or a half year, always inside
// the plan year. Stored as the first day of its first month and the last day of its last month;
// the due date is that last day.

export type PlanPeriod =
  | { readonly kind: 'month'; readonly month: number }
  | { readonly kind: 'months'; readonly from: number; readonly to: number }
  | { readonly kind: 'half'; readonly half: 1 | 2 }

export type PeriodDates = { readonly start: string; readonly end: string }

const pad = (n: number) => String(n).padStart(2, '0')

export function monthStart(year: number, month: number): string {
  return `${year}-${pad(month)}-01`
}

// The last day of a month, read in UTC so no zone moves it.
export function monthEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${pad(month)}-${pad(last)}`
}

function months(period: PlanPeriod): { from: number; to: number } {
  switch (period.kind) {
    case 'month':
      return { from: period.month, to: period.month }
    case 'months':
      return { from: period.from, to: period.to }
    case 'half':
      return period.half === 1 ? { from: 1, to: 6 } : { from: 7, to: 12 }
  }
}

// A period as dates in `year`. Undefined for months off the calendar or a run that ends before it
// starts.
export function periodDates(
  year: number,
  period: PlanPeriod,
): PeriodDates | undefined {
  const { from, to } = months(period)
  const valid = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12
  if (!valid(from) || !valid(to) || from > to) return undefined
  return { start: monthStart(year, from), end: monthEnd(year, to) }
}

// The period stored dates stand for, as the form shows it: a half year when they span exactly
// one, a single month, else a run of months.
export function periodOf(dates: PeriodDates): PlanPeriod {
  const from = Number(dates.start.slice(5, 7))
  const to = Number(dates.end.slice(5, 7))
  if (from === 1 && to === 6) return { kind: 'half', half: 1 }
  if (from === 7 && to === 12) return { kind: 'half', half: 2 }
  if (from === to) return { kind: 'month', month: from }
  return { kind: 'months', from, to }
}

// The first and last day of a plan year.
export function yearBounds(year: number): PeriodDates {
  return { start: `${year}-01-01`, end: `${year}-12-31` }
}

export function inYear(year: number, day: string): boolean {
  return day.slice(0, 4) === String(year)
}
