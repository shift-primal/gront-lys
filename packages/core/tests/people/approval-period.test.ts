import { describe, expect, it } from 'vitest'
import {
  addContinuingEducationForm,
  approvalPeriodForm,
  approvalStatus,
  canRecordDoneOn,
  canSetPeriodEnd,
  classGroupOf,
  continuingEducationWarnFrom,
  endsOnNewYearsEve,
  healthState,
  healthWindowStart,
  partCounted,
  partsOwed,
  periodStart,
} from '../../src/people/approval-period.ts'

const memberId = '01900000-0000-7000-8000-000000000001'
const row = (part: string, completedOn: string, id = completedOn) => ({
  id: `${part}-${id}`,
  part: part as 'general',
  completedOn,
})

describe('the period window (AC-2)', () => {
  it('starts a first period of § 36 on 1 January of the year before its end', () => {
    expect(periodStart('2026-12-31')).toBe('2025-01-01')
    expect(periodStart('2030-12-31')).toBe('2029-01-01')
  })

  it('starts a later period five years before its end plus a day', () => {
    expect(periodStart('2031-12-31')).toBe('2027-01-01')
    expect(periodStart('2036-12-31')).toBe('2032-01-01')
  })

  it('opens the health window six months ahead and the warning twelve', () => {
    expect(healthWindowStart('2026-12-31')).toBe('2026-07-01')
    expect(continuingEducationWarnFrom('2026-12-31')).toBe('2026-01-01')
    // A month end clamps: 30 June minus 6 months is 30 December, plus a day.
    expect(healthWindowStart('2027-06-30')).toBe('2026-12-31')
  })
})

describe('parts owed (AC-4)', () => {
  it('maps every class to its § 24 group, B, B96 and AM147 to none', () => {
    expect(['A1', 'A2', 'A'].map(classGroupOf)).toEqual(['mc', 'mc', 'mc'])
    expect(
      ['C1', 'C1E', 'C', 'CE', 'D1', 'D1E', 'D', 'DE'].map(classGroupOf),
    ).toEqual(Array(8).fill('heavy'))
    expect(['AM146', 'BE', 'S', 'T'].map(classGroupOf)).toEqual([
      'am146',
      'be',
      's',
      't',
    ])
    expect(['B', 'B78', 'B96', 'AM147'].map(classGroupOf)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  it('asks a teacher with B classes for the general part only', () => {
    expect(partsOwed('teacher', ['B', 'B96', 'AM147'])).toEqual(['general'])
  })

  it('adds one part per group held, once, in part order', () => {
    expect(partsOwed('teacher', ['C', 'A2', 'A', 'B'])).toEqual([
      'general',
      'mc',
      'heavy',
    ])
  })

  it('adds the leader part for the faglig leder only, and nothing for office', () => {
    expect(partsOwed('faglig_leder', ['B'])).toEqual(['general', 'leader'])
    expect(partsOwed('deputy_lead', ['A'])).toEqual(['general', 'mc'])
    expect(partsOwed('office', ['B'])).toEqual([])
  })
})

describe('what counts (AC-6)', () => {
  it('counts a part done from the period start through its end, the latest first', () => {
    const rows = [
      row('general', '2024-12-31'),
      row('general', '2025-01-01'),
      row('general', '2026-05-01'),
      row('general', '2027-01-01'),
    ]
    expect(partCounted(rows, 'general', '2026-12-31')?.completedOn).toBe(
      '2026-05-01',
    )
    expect(
      partCounted(
        [rows[0], rows[3]].filter((r) => r !== undefined),
        'general',
        '2026-12-31',
      ),
    ).toBeUndefined()
    expect(partCounted(rows, 'mc', '2026-12-31')).toBeUndefined()
  })

  it('reads health as not yet, due, done or missing around its window', () => {
    const end = '2026-12-31'
    expect(healthState(undefined, undefined, '2027-01-01')).toBeUndefined()
    expect(healthState(undefined, end, '2026-06-30')).toBe('not_yet')
    expect(healthState(undefined, end, '2026-07-01')).toBe('due')
    expect(healthState(undefined, end, end)).toBe('due')
    expect(healthState(undefined, end, '2027-01-01')).toBe('missing')
    expect(healthState('2026-07-01', end, '2027-01-01')).toBe('done')
    expect(healthState('2026-06-30', end, '2026-08-01')).toBe('due')
  })
})

describe('approvalStatus (AC-4 to AC-6)', () => {
  it('shows each owed part with its counted row, and every other row apart', () => {
    const old = row('general', '2024-06-01')
    const now = row('general', '2026-02-01')
    const be = row('be', '2025-05-01')
    const status = approvalStatus(
      {
        role: 'teacher',
        periodEndsOn: '2026-12-31',
        healthDeliveredOn: '2026-08-01',
        rows: [old, now, be],
        activeClassCodes: ['B'],
      },
      '2026-10-18',
    )
    expect(status.period).toEqual({
      start: '2025-01-01',
      end: '2026-12-31',
      healthWindowStart: '2026-07-01',
      warnFrom: '2026-01-01',
    })
    expect(status.health).toBe('done')
    expect(status.healthCounted).toBe(true)
    expect(status.parts).toEqual([{ part: 'general', row: now, state: 'done' }])
    expect(status.otherRows).toEqual([be, old])
  })

  it('has no states without a period end', () => {
    const status = approvalStatus(
      {
        role: 'faglig_leder',
        periodEndsOn: undefined,
        healthDeliveredOn: undefined,
        rows: [],
        activeClassCodes: [],
      },
      '2026-10-18',
    )
    expect(status.period).toBeUndefined()
    expect(status.health).toBeUndefined()
    expect(status.parts).toEqual([
      { part: 'general', row: undefined, state: undefined },
      { part: 'leader', row: undefined, state: undefined },
    ])
  })
})

describe('forms and date rules (AC-1, AC-3, AC-5)', () => {
  it('clears the period when no date is sent', () => {
    expect(approvalPeriodForm.parse({ memberId, version: 2 })).toEqual({
      memberId,
      version: 2,
    })
  })

  it('takes a known part and a real day only', () => {
    expect(
      addContinuingEducationForm.safeParse({
        memberId,
        part: 'general',
        completedOn: '2026-02-30',
      }).success,
    ).toBe(false)
    expect(
      addContinuingEducationForm.safeParse({
        memberId,
        part: 'continuing_education',
        completedOn: '2026-02-01',
      }).success,
    ).toBe(false)
  })

  it('bounds the period end, and refuses a done date after today', () => {
    const today = '2026-10-18'
    expect(canSetPeriodEnd('2031-12-31', today).ok).toBe(true)
    expect(canSetPeriodEnd('2046-10-19', today)).toEqual({
      ok: false,
      error: 'invalid_date',
    })
    expect(canRecordDoneOn(today, today).ok).toBe(true)
    expect(canRecordDoneOn('2026-10-19', today)).toEqual({
      ok: false,
      error: 'in_future',
    })
  })

  it('knows a 31 December end', () => {
    expect(endsOnNewYearsEve('2026-12-31')).toBe(true)
    expect(endsOnNewYearsEve('2026-12-30')).toBe(false)
  })
})
