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
