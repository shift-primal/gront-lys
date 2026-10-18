import { osloDay } from '../oslo.ts'

// 31 December of the fifth year after `at`, counted in Europe/Oslo: our one rule for how long
// a leaver's names and a closed school's records are kept (spec 0024). No rule sets a period for
// these records (tof § 6-6 (2) names none), so five years is a product choice, by analogy with
// the elevfortegnelse and opplæringskort of tof § 5-5 (4) and § 5-6 (4), which Grønt Lys does
// not hold. The data processing agreement states it.
export function retainedUntil(at: Date): string {
  const year = Number(osloDay(at).slice(0, 4))
  return `${year + 5}-12-31`
}

export function isPastRetention(at: Date, now: Date): boolean {
  return osloDay(now) > retainedUntil(at)
}
