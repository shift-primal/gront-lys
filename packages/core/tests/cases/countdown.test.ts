import { describe, expect, it } from 'vitest'
import { countdownView } from '../../src/cases/countdown.ts'

// Noon on 22 October 2026 in Oslo.
const now = new Date('2026-10-22T10:00:00Z')

function due(dueOn: string | undefined, extra: object = {}) {
  return countdownView({ dueOn, stage: 'in_progress', ...extra }, now)
}

describe('countdownView', () => {
  it('reads each distance from the due date by the rules of spec 0032, AC-13', () => {
    expect(due('2026-10-19')).toEqual({ tone: 'danger', kind: 'over', days: 3 })
    expect(due('2026-10-22')).toEqual({ tone: 'warning', kind: 'today' })
    expect(due('2026-10-23')).toEqual({ tone: 'warning', kind: 'tomorrow' })
    expect(due('2026-10-27')).toEqual({
      tone: 'warning',
      kind: 'days',
      days: 5,
    })
    expect(due('2026-10-29')).toEqual({
      tone: 'warning',
      kind: 'days',
      days: 7,
    })
    expect(due('2026-10-30')).toEqual({
      tone: 'neutral',
      kind: 'days',
      days: 8,
    })
    expect(due('2026-11-04')).toEqual({
      tone: 'neutral',
      kind: 'days',
      days: 13,
    })
    expect(due('2026-11-05')).toEqual({
      tone: 'neutral',
      kind: 'date',
      date: '2026-11-05',
    })
    expect(due(undefined)).toEqual({ tone: 'muted', kind: 'none' })
  })

  it('counts in Oslo days: just after midnight in Oslo is already the next day', () => {
    // 23:30 UTC on 22 October is 01:30 on 23 October in Oslo.
    const late = new Date('2026-10-22T23:30:00Z')
    expect(countdownView({ dueOn: '2026-10-23', stage: 'new' }, late)).toEqual({
      tone: 'warning',
      kind: 'today',
    })
  })

  it('reads a closed or cancelled case as such, muted, whatever its date', () => {
    expect(
      countdownView({ dueOn: '2026-10-01', stage: 'closed' }, now),
    ).toEqual({
      tone: 'muted',
      kind: 'closed',
    })
    expect(
      countdownView({ dueOn: '2026-10-01', stage: 'cancelled' }, now),
    ).toEqual({
      tone: 'muted',
      kind: 'cancelled',
    })
  })

  it('never reads a backfilled TEA case as late', () => {
    expect(due('2026-10-01', { backfill: true })).toEqual({
      tone: 'muted',
      kind: 'backfill',
    })
    expect(due('2026-10-27', { backfill: true })).toEqual({
      tone: 'warning',
      kind: 'days',
      days: 5,
    })
  })

  it('reads an open meeting past its date with no minutes as minutes missing', () => {
    expect(due('2026-10-20', { minutesMissing: true })).toEqual({
      tone: 'warning',
      kind: 'minutes_missing',
    })
  })

  it('reads a held event past its date as that date, never late', () => {
    expect(due('2026-10-20', { held: true })).toEqual({
      tone: 'neutral',
      kind: 'date',
      date: '2026-10-20',
    })
    expect(due('2026-10-20', { held: true, minutesMissing: true })).toEqual({
      tone: 'warning',
      kind: 'minutes_missing',
    })
  })
})
