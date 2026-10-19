import { describe, expect, it } from 'vitest'
import { nextDeletionDay } from '../../src/audit/retention.ts'

// Spec 0016, AC-10.
describe('nextDeletionDay', () => {
  it('is the oldest entry’s Oslo day plus five years and one day', () => {
    // 10:00 Oslo on 1 March 2026 (winter time).
    expect(nextDeletionDay(new Date('2026-03-01T09:00:00Z'))).toBe('2031-03-02')
  })

  it('takes the Oslo day, also across a daylight saving change', () => {
    // 00:30 Oslo on 30 March 2026, the day after the clocks went forward.
    expect(nextDeletionDay(new Date('2026-03-29T22:30:00Z'))).toBe('2031-03-31')
    // 23:30 UTC on 24 October 2026 is 01:30 on 25 October in Oslo.
    expect(nextDeletionDay(new Date('2026-10-24T23:30:00Z'))).toBe('2031-10-26')
  })

  it('moves 29 February to 28 February, as Postgres does, then adds the day', () => {
    expect(nextDeletionDay(new Date('2028-02-29T12:00:00Z'))).toBe('2033-03-01')
  })
})
