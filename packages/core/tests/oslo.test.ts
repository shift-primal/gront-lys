import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  addYears,
  osloDay,
  osloMidnight,
  osloWhen,
} from '../src/oslo.ts'

describe('osloWhen (spec 0007)', () => {
  const now = new Date('2026-10-03T10:00:00Z')

  it('says today with the Oslo time and a dot', () => {
    expect(osloWhen(new Date('2026-10-03T06:12:00Z'), now)).toEqual({
      kind: 'today',
      time: '08.12',
    })
  })

  it('says yesterday across Oslo midnight, not UTC', () => {
    // 23:30 UTC on 1 October is 01:30 on 2 October in Oslo.
    expect(osloWhen(new Date('2026-10-01T23:30:00Z'), now)).toEqual({
      kind: 'yesterday',
      time: '01.30',
    })
  })

  it('gives the date this year, and with the year for another year', () => {
    expect(osloWhen(new Date('2026-09-14T10:00:00Z'), now)).toEqual({
      kind: 'date',
      day: '2026-09-14',
    })
    expect(osloWhen(new Date('2025-10-03T10:00:00Z'), now)).toEqual({
      kind: 'dateWithYear',
      day: '2025-10-03',
    })
  })

  it('adds whole days across the clock change', () => {
    expect(addDays('2026-10-25', -1)).toBe('2026-10-24')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(osloDay(new Date('2026-10-25T23:30:00Z'))).toBe('2026-10-26')
  })
})

describe('addMonths (spec 0013, AC-7)', () => {
  it('moves by calendar months and clamps to the month end', () => {
    expect(addMonths('2026-10-14', 6)).toBe('2027-04-14')
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28')
    expect(addMonths('2027-08-31', 6)).toBe('2028-02-29')
    expect(addMonths('2026-01-31', -2)).toBe('2025-11-30')
    expect(addMonths('2024-02-29', 240)).toBe('2044-02-29')
  })
})

// Spec 0016, AC-10 and AC-4.
describe('addYears', () => {
  it('moves by whole years and clamps 29 February', () => {
    expect(addYears('2026-03-01', 5)).toBe('2031-03-01')
    expect(addYears('2028-02-29', 5)).toBe('2033-02-28')
    expect(addYears('2028-02-29', 4)).toBe('2032-02-29')
  })
})

describe('osloMidnight', () => {
  it('is 23:00 UTC the day before in winter and 22:00 in summer', () => {
    expect(osloMidnight('2026-01-15').toISOString()).toBe(
      '2026-01-14T23:00:00.000Z',
    )
    expect(osloMidnight('2026-07-01').toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    )
  })

  it('gives 23 and 25 hour days around the clock changes', () => {
    const hours = (day: string, next: string) =>
      (osloMidnight(next).getTime() - osloMidnight(day).getTime()) / 3_600_000
    expect(hours('2026-03-29', '2026-03-30')).toBe(23)
    expect(hours('2026-10-25', '2026-10-26')).toBe(25)
  })
})
