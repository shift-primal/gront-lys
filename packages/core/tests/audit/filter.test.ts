import { describe, expect, it } from 'vitest'
import {
  auditFilterSchema,
  auditRange,
  isFiltered,
  isFirstOpen,
  logSources,
} from '../../src/audit/filter.ts'

const id = '7d1c2f0e-3a4b-4c5d-8e9f-0a1b2c3d4e5f'

// Spec 0016, AC-4.
describe('auditFilterSchema', () => {
  it('keeps every well formed filter', () => {
    expect(
      auditFilterSchema.parse({
        person: id,
        area: 'support',
        from: '2026-10-01',
        to: '2026-10-19',
        cursor: 'o_x',
      }),
    ).toEqual({
      person: id,
      area: 'support',
      from: '2026-10-01',
      to: '2026-10-19',
      cursor: 'o_x',
    })
  })

  it('drops each malformed value on its own, never failing', () => {
    expect(
      auditFilterSchema.parse({
        person: 'kari',
        area: 'everything',
        from: '19.10.2026',
        to: '2026-10-19',
        cursor: 'x'.repeat(201),
      }),
    ).toEqual({ to: '2026-10-19' })
  })
})

describe('isFiltered', () => {
  it('counts the filters, not the page', () => {
    expect(isFiltered({ cursor: 'o_x' })).toBe(false)
    expect(isFiltered({ area: 'cases' })).toBe(true)
    expect(isFiltered({ to: '2026-10-19' })).toBe(true)
  })
})

// AC-6: only the first, unfiltered page records the log as opened.
describe('isFirstOpen', () => {
  it('is the unpaged, unfiltered log only', () => {
    expect(isFirstOpen({})).toBe(true)
    expect(isFirstOpen({ cursor: 'o_x' })).toBe(false)
    expect(isFirstOpen({ person: id })).toBe(false)
    expect(isFirstOpen({ reads: true })).toBe(false)
  })
})

describe('logSources', () => {
  it('leaves the reads out unless asked for, a person is chosen, or their area is chosen', () => {
    expect(logSources({})).toEqual(['m', 's', 'c', 'p'])
    expect(logSources({ reads: true })).toEqual(['m', 's', 'c', 'p', 'a'])
    expect(logSources({ area: 'access' })).toEqual(['a'])
    expect(logSources({ area: 'cases', reads: true })).toEqual(['c'])
    expect(logSources({ person: id })).toEqual(['m', 's', 'c', 'p', 'a'])
  })
})

describe('auditRange', () => {
  it('runs from Oslo midnight of "Fra" to Oslo midnight after "Til"', () => {
    expect(auditRange({ from: '2026-01-15', to: '2026-07-01' })).toEqual({
      ok: true,
      value: {
        fromAt: new Date('2026-01-14T23:00:00Z'),
        toAt: new Date('2026-07-01T22:00:00Z'),
      },
    })
  })

  it('takes one day as its whole 23 or 25 hours', () => {
    expect(auditRange({ from: '2026-03-29', to: '2026-03-29' })).toEqual({
      ok: true,
      value: {
        fromAt: new Date('2026-03-28T23:00:00Z'),
        toAt: new Date('2026-03-29T22:00:00Z'),
      },
    })
    expect(auditRange({ from: '2026-10-25', to: '2026-10-25' })).toEqual({
      ok: true,
      value: {
        fromAt: new Date('2026-10-24T22:00:00Z'),
        toAt: new Date('2026-10-25T23:00:00Z'),
      },
    })
  })

  it('leaves an open end open', () => {
    expect(auditRange({})).toEqual({ ok: true, value: {} })
    expect(auditRange({ to: '2026-10-19' })).toEqual({
      ok: true,
      value: { toAt: new Date('2026-10-19T22:00:00Z') },
    })
  })

  it('refuses "Til" before "Fra"', () => {
    expect(auditRange({ from: '2026-10-19', to: '2026-10-18' })).toEqual({
      ok: false,
      error: 'range_reversed',
    })
  })
})
