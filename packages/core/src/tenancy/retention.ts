const osloDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// The calendar date in Europe/Oslo as YYYY-MM-DD, whatever zone the runtime is in.
function osloDay(at: Date): string {
  const parts = Object.fromEntries(
    osloDate.formatToParts(at).map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

// 31 December of the fifth year after `at`, counted in Europe/Oslo: our one rule for how long
// a leaver's names and a closed school's records are kept (tof § 5-5 (4), § 5-6 (4)).
export function retainedUntil(at: Date): string {
  const year = Number(osloDay(at).slice(0, 4))
  return `${year + 5}-12-31`
}

export function isPastRetention(at: Date, now: Date): boolean {
  return osloDay(now) > retainedUntil(at)
}
