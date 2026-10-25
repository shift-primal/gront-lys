import { addDays, osloDay } from '@gront-lys/core/oslo'

// The demo year's calendar (spec 0039, AC-2): every story date is counted from the day the seed
// runs, so the demo never ages. Pure; `today` is the Oslo day of the seed's `now`.

export type DemoCalendar = {
  readonly today: string
  readonly year: number
  readonly lastYear: number
  // The MC season the story's bane days fall in: this year from 16 August, else last year, so a
  // season date is always in the past and never in winter.
  readonly seasonYear: number
  // Jonas Moe's first day: 75 days ago, moved back to 21 November when it falls on 22 November
  // to 22 January, then off a weekend (to the Friday before, or the Monday after in January), so his line (added a
  // week before) lands after the plan's lock date of 15 January and his first hospitering
  // (start + 19) is counted before the year is closed on 12 December.
  readonly jonasStart: string
}

// A story date: days before today, a fixed day in a named year, or days from Jonas's start.
export type DemoDay =
  | { readonly daysAgo: number }
  | {
      readonly year: 'last' | 'this' | 'season'
      readonly month: number
      readonly day: number
    }
  | { readonly fromJonas: number }

export function demoCalendar(today: string): DemoCalendar {
  const year = Number(today.slice(0, 4))
  const seasonYear = today >= `${year}-08-16` ? year : year - 1
  const start = addDays(today, -75)
  const startYear = Number(start.slice(0, 4))
  const clamped =
    start < `${startYear}-01-23`
      ? `${startYear - 1}-11-21`
      : start > `${startYear}-11-21`
        ? `${startYear}-11-21`
        : start
  return {
    today,
    year,
    lastYear: year - 1,
    seasonYear,
    jonasStart: startOnWeekday(clamped),
  }
}

// A teacher starts on a weekday: a Saturday or Sunday moves back to the Friday before, or on to
// the Monday after when the Friday is before 23 January (his line would land on the lock date).
function startOnWeekday(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  if (weekday !== 0 && weekday !== 6) return day
  const friday = addDays(day, weekday === 6 ? -1 : -2)
  return friday.slice(5) < '01-23'
    ? addDays(day, weekday === 6 ? 2 : 1)
    : friday
}

const pad = (n: number) => String(n).padStart(2, '0')

// The day before the weekend move.
function plainDay(day: DemoDay, cal: DemoCalendar): string {
  if ('daysAgo' in day) return addDays(cal.today, -day.daysAgo)
  if ('fromJonas' in day) return addDays(cal.jonasStart, day.fromJonas)
  const year =
    day.year === 'last'
      ? cal.lastYear
      : day.year === 'this'
        ? cal.year
        : cal.seasonYear
  return `${year}-${pad(day.month)}-${pad(day.day)}`
}

// A story date as an Oslo day. A Saturday or Sunday moves to the Monday after, so the office and
// the leader work on weekdays, unless that Monday is after today. `shift` moves a `daysAgo` day
// first, by the days the item's first day moved, so "the day after" a report moved to Monday is
// still the day after (never past today).
export function resolveDay(day: DemoDay, cal: DemoCalendar, shift = 0): string {
  const plain = plainDay(day, cal)
  const shifted =
    shift !== 0 && 'daysAgo' in day && plain <= cal.today
      ? minDay(addDays(plain, shift), cal.today)
      : plain
  const weekday = new Date(`${shifted}T00:00:00Z`).getUTCDay()
  if (weekday !== 0 && weekday !== 6) return shifted
  const monday = addDays(shifted, weekday === 6 ? 2 : 1)
  return monday > cal.today ? shifted : monday
}

// The days a story day moves for the weekend: what `shift` takes for the rest of its item.
export function weekendShift(day: DemoDay, cal: DemoCalendar): number {
  if (!('daysAgo' in day)) return 0
  const plain = plainDay(day, cal)
  return Math.round(
    (Date.parse(resolveDay(day, cal)) - Date.parse(plain)) / 86_400_000,
  )
}

const minDay = (a: string, b: string) => (a < b ? a : b)

const osloClock = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// The instant an Oslo day and time ("HH:MM") is: one or two hours before the same UTC clock,
// whichever reads back as that day and time.
export function at(day: string, time: string): Date {
  for (const offset of [1, 2]) {
    const candidate = new Date(
      Date.parse(`${day}T${time}:00Z`) - offset * 3_600_000,
    )
    const clock = osloClock.format(candidate)
    if (osloDay(candidate) === day && clock === time) return candidate
  }
  throw new Error(`no Oslo time ${day} ${time}`)
}
