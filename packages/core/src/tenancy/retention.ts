import { osloDay } from '../oslo.ts'

// 31 December of the fifth year after `at`, counted in Europe/Oslo: our one rule for how long
// a leaver's names and a closed school's records are kept (tof § 5-5 (4), § 5-6 (4)).
export function retainedUntil(at: Date): string {
  const year = Number(osloDay(at).slice(0, 4))
  return `${year + 5}-12-31`
}

export function isPastRetention(at: Date, now: Date): boolean {
  return osloDay(now) > retainedUntil(at)
}
