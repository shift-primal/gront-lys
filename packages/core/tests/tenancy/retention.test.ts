import { describe, expect, it } from 'vitest'
import { isPastRetention, retainedUntil } from '../../src/tenancy/retention.ts'

describe('retainedUntil', () => {
  it('keeps until 31 December of the fifth year after', () => {
    expect(retainedUntil(new Date('2026-03-14T10:00:00Z'))).toBe('2031-12-31')
  })

  it('counts the year in Oslo, where 23:30 UTC on 31 December is already the next year', () => {
    expect(retainedUntil(new Date('2026-12-31T23:30:00Z'))).toBe('2032-12-31')
    expect(retainedUntil(new Date('2026-12-31T22:59:00Z'))).toBe('2031-12-31')
  })

  it('reads a summer instant in Oslo time, already the next day there', () => {
    expect(retainedUntil(new Date('2026-07-01T22:30:00Z'))).toBe('2031-12-31')
  })
})

describe('isPastRetention', () => {
  const left = new Date('2026-03-14T10:00:00Z')

  it('is false through 31 December in Oslo', () => {
    expect(isPastRetention(left, new Date('2031-12-31T22:59:00Z'))).toBe(false)
    expect(isPastRetention(left, new Date('2027-01-01T00:00:00Z'))).toBe(false)
  })

  it('is true from 1 January in Oslo, while UTC still says 31 December', () => {
    expect(isPastRetention(left, new Date('2031-12-31T23:00:00Z'))).toBe(true)
    expect(isPastRetention(left, new Date('2040-06-01T12:00:00Z'))).toBe(true)
  })

  it('starts the clock in the Oslo year, for a leave just after midnight on New Year', () => {
    const newYear = new Date('2026-12-31T23:30:00Z')
    expect(isPastRetention(newYear, new Date('2032-06-01T12:00:00Z'))).toBe(
      false,
    )
    expect(isPastRetention(newYear, new Date('2032-12-31T23:00:00Z'))).toBe(
      true,
    )
  })
})
