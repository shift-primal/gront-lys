import { addDays, addYears, osloDay } from '../oslo.ts'

// The day the oldest entry is deleted by at the latest (spec 0016, AC-10): its Europe/Oslo day plus
// five years, plus one day, since the nightly prune may run just before the row turns five.
export function nextDeletionDay(oldestAt: Date): string {
  return addDays(addYears(osloDay(oldestAt), 5), 1)
}
