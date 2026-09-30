import { osloDay } from '../oslo.ts'

const dayMs = 86_400_000

function utcMidnight(day: string): number {
  return Date.parse(`${day}T00:00:00Z`)
}

// Overdue from the day after `dueOn`, in Europe/Oslo.
export function isOverdue(dueOn: string, now: Date): boolean {
  return osloDay(now) > dueOn
}

// Calendar days, 0 on the due day and negative when late. Both dates are read as UTC
// midnight, so a clock change never makes a day 23 or 25 hours long.
export function daysLeft(dueOn: string, now: Date): number {
  return (utcMidnight(dueOn) - utcMidnight(osloDay(now))) / dayMs
}
