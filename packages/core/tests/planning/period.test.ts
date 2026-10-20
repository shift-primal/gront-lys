import { describe, expect, it } from 'vitest'
import { monthEnd, periodDates, periodOf } from '../../src/planning/period.ts'

// Spec 0025, AC-3: a line's "Når" as stored dates and back.
describe('periodDates', () => {
  it('turns a month into its first and last day', () => {
    expect(periodDates(2027, { kind: 'month', month: 2 })).toEqual({
      start: '2027-02-01',
      end: '2027-02-28',
    })
    expect(periodDates(2028, { kind: 'month', month: 2 })?.end).toBe(
      '2028-02-29',
    )
  })

  it('turns a run of months and a half year into dates', () => {
    expect(periodDates(2027, { kind: 'months', from: 3, to: 5 })).toEqual({
      start: '2027-03-01',
      end: '2027-05-31',
    })
    expect(periodDates(2027, { kind: 'half', half: 1 })).toEqual({
      start: '2027-01-01',
      end: '2027-06-30',
    })
    expect(periodDates(2027, { kind: 'half', half: 2 })).toEqual({
      start: '2027-07-01',
      end: '2027-12-31',
    })
  })

  it('refuses a run that ends before it starts, or a month off the calendar', () => {
    expect(periodDates(2027, { kind: 'months', from: 5, to: 3 })).toBe(
      undefined,
    )
    expect(periodDates(2027, { kind: 'month', month: 13 })).toBe(undefined)
    expect(periodDates(2027, { kind: 'month', month: 0 })).toBe(undefined)
  })
})

describe('periodOf', () => {
  it('reads stored dates back as the form shows them', () => {
    expect(periodOf({ start: '2027-04-01', end: '2027-04-30' })).toEqual({
      kind: 'month',
      month: 4,
    })
    expect(periodOf({ start: '2027-04-01', end: '2027-09-30' })).toEqual({
      kind: 'months',
      from: 4,
      to: 9,
    })
    expect(periodOf({ start: '2027-07-01', end: '2027-12-31' })).toEqual({
      kind: 'half',
      half: 2,
    })
  })

  it('knows the last day of every month', () => {
    expect(monthEnd(2027, 12)).toBe('2027-12-31')
    expect(monthEnd(2027, 4)).toBe('2027-04-30')
  })
})
