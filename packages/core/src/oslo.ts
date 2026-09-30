const osloDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// The calendar date in Europe/Oslo as YYYY-MM-DD, whatever zone the runtime is in.
export function osloDay(at: Date): string {
  const parts = Object.fromEntries(
    osloDate.formatToParts(at).map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}
