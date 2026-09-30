import { describe, expect, it } from 'vitest'
import { daysLeft, isOverdue } from '../../src/cases/due.ts'

describe('due dates in Europe/Oslo (AC-17)', () => {
  it('is not overdue on the due day and is from 00:30 Oslo time the day after', () => {
    expect(isOverdue('2026-10-05', new Date('2026-10-05T21:59:00Z'))).toBe(
      false,
    )
    expect(isOverdue('2026-10-05', new Date('2026-10-05T22:30:00Z'))).toBe(true)
  })

  it('counts calendar days, 0 on the due day and negative when late', () => {
    const now = new Date('2026-10-05T10:00:00Z')
    expect(daysLeft('2026-10-05', now)).toBe(0)
    expect(daysLeft('2026-10-08', now)).toBe(3)
    expect(daysLeft('2026-10-01', now)).toBe(-4)
  })

  it('stays whole across the October clock change', () => {
    // Summer time ends 25 October 2026 at 03:00 in Oslo.
    const beforeChange = new Date('2026-10-24T22:30:00Z')
    expect(daysLeft('2026-10-26', beforeChange)).toBe(1)
    expect(isOverdue('2026-10-25', new Date('2026-10-25T23:30:00Z'))).toBe(true)
    expect(isOverdue('2026-10-25', new Date('2026-10-25T22:59:00Z'))).toBe(
      false,
    )
  })
})
