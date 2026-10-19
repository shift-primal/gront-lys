const osloDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const osloTime = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const dayMs = 86_400_000

function partsOf(
  format: Intl.DateTimeFormat,
  at: Date,
): Record<string, string> {
  return Object.fromEntries(
    format.formatToParts(at).map((p) => [p.type, p.value]),
  )
}

// The calendar date in Europe/Oslo as YYYY-MM-DD, whatever zone the runtime is in.
export function osloDay(at: Date): string {
  const parts = partsOf(osloDate, at)
  return `${parts.year}-${parts.month}-${parts.day}`
}

// A YYYY-MM-DD date moved by whole days, read as UTC midnight so no clock change bends it.
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * dayMs)
    .toISOString()
    .slice(0, 10)
}

// When something happened, as the UI words it (spec 0007): "i dag kl. 08.12", "i går kl. 14.30",
// "3. oktober", "3. oktober 2025". Core picks the case and the parts in Europe/Oslo; the UI puts
// them into Paraglide words. The time separator is always ".".
export type OsloWhen =
  | { readonly kind: 'today' | 'yesterday'; readonly time: string }
  | { readonly kind: 'date' | 'dateWithYear'; readonly day: string }

export function osloWhen(at: Date, now: Date): OsloWhen {
  const day = osloDay(at)
  const today = osloDay(now)
  const time = () => {
    const parts = partsOf(osloTime, at)
    return `${parts.hour}.${parts.minute}`
  }
  if (day === today) return { kind: 'today', time: time() }
  if (day === addDays(today, -1)) return { kind: 'yesterday', time: time() }
  return {
    kind: day.slice(0, 4) === today.slice(0, 4) ? 'date' : 'dateWithYear',
    day,
  }
}

// A YYYY-MM-DD date moved by whole calendar months. A day past the target month's end is clamped
// to its last day, so 31 August plus 6 months is 28 (or 29) February (spec 0013, AC-7).
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  const first = new Date(Date.UTC(year, month - 1 + months, 1))
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate()
  first.setUTCDate(Math.min(date, last))
  return first.toISOString().slice(0, 10)
}

// A YYYY-MM-DD date moved by whole years, as Postgres `interval '5 years'` moves it: 29 February
// becomes 28 February in a year without one (spec 0016, AC-10).
export function addYears(day: string, years: number): string {
  return addMonths(day, years * 12)
}

// The instant a Europe/Oslo calendar day starts: 23:00 UTC the day before in winter, 22:00 in
// summer. Midnight is never skipped or repeated in Oslo; its clock changes at 02:00 and 03:00.
export function osloMidnight(day: string): Date {
  const before = addDays(day, -1)
  for (const hour of ['23', '22']) {
    const at = new Date(`${before}T${hour}:00:00Z`)
    const parts = partsOf(osloTime, at)
    if (osloDay(at) === day && parts.hour === '00') return at
  }
  throw new Error(`no Oslo midnight for ${day}`)
}
