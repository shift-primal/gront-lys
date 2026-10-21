import { describe, expect, it } from 'vitest'
import {
  addContinuingEducationForm,
  approvalPeriod,
  approvalPeriodFields,
  approvalPeriodForm,
  approvalStatus,
  b96WithoutBe,
  canRecordDoneOn,
  canSetPeriod,
  classGroupOf,
  continuingEducationWarnFrom,
  healthReminder,
  healthWindowStart,
  leaderEducationOn,
  newApprovalCovers,
  partCounted,
  partsOwed,
  periodStart,
  periodWarnings,
} from '../../src/people/approval-period.ts'

const memberId = '01900000-0000-7000-8000-000000000001'
const row = (part: string, completedOn: string, id = completedOn) => ({
  id: `${part}-${id}`,
  part: part as 'general',
  completedOn,
})
const group1 = { startsOn: '2025-01-01', endsOn: '2026-12-31' }
const later = { startsOn: '2027-01-01', endsOn: '2031-12-31' }
const cls = (code: string, specialEducationOn?: string) => ({
  code,
  specialEducationOn,
})

describe('the period window (AC-2)', () => {
  it('prefills a first period of § 36 from 1 January of the year before its end', () => {
    expect(periodStart('2026-12-31')).toBe('2025-01-01')
    expect(periodStart('2030-12-31')).toBe('2029-01-01')
  })

  it('prefills a later period five years before its end plus a day', () => {
    expect(periodStart('2031-12-31')).toBe('2027-01-01')
    expect(periodStart('2036-12-31')).toBe('2032-01-01')
  })

  it('keeps the start it is given, and derives the windows from the end', () => {
    expect(approvalPeriod('2026-01-01', '2030-12-31')).toEqual({
      start: '2026-01-01',
      end: '2030-12-31',
      healthWindowStart: '2030-07-01',
      warnFrom: '2030-01-01',
    })
  })

  it('opens the health window six months ahead and the warning twelve', () => {
    expect(healthWindowStart('2026-12-31')).toBe('2026-07-01')
    expect(continuingEducationWarnFrom('2026-12-31')).toBe('2026-01-01')
    // A month end clamps: 30 June minus 6 months is 30 December, plus a day.
    expect(healthWindowStart('2027-06-30')).toBe('2026-12-31')
  })
})

describe('parts owed (AC-4, AC-22)', () => {
  it('maps every class to its § 24 group, B96 with BE, and B and AM147 to none', () => {
    expect(['A1', 'A2', 'A'].map(classGroupOf)).toEqual(['mc', 'mc', 'mc'])
    expect(
      ['C1', 'C1E', 'C', 'CE', 'D1', 'D1E', 'D', 'DE'].map(classGroupOf),
    ).toEqual(Array(8).fill('heavy'))
    expect(['AM146', 'BE', 'B96', 'S', 'T'].map(classGroupOf)).toEqual([
      'am146',
      'be',
      'be',
      's',
      't',
    ])
    expect(['B', 'B78', 'AM147'].map(classGroupOf)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it('asks a teacher with B and AM147 for the general part only', () => {
    expect(partsOwed('teacher', ['B', 'AM147'])).toEqual(['general'])
  })

  it('asks for the BE part once for BE and B96, and not for B96 alone', () => {
    expect(partsOwed('teacher', ['B', 'B96', 'BE'])).toEqual(['general', 'be'])
    expect(partsOwed('teacher', ['B', 'B96'])).toEqual(['general'])
    expect(b96WithoutBe(['B', 'B96'])).toBe(true)
    expect(b96WithoutBe(['B96', 'BE'])).toBe(false)
    expect(b96WithoutBe(['B'])).toBe(false)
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
  it('counts a part done from the stored start through the end, the latest first', () => {
    const rows = [
      row('general', '2024-12-31'),
      row('general', '2025-01-01'),
      row('general', '2026-05-01'),
      row('general', '2027-01-01'),
    ]
    const period = { start: '2025-01-01', end: '2026-12-31' }
    expect(partCounted(rows, 'general', period)?.completedOn).toBe('2026-05-01')
    expect(
      partCounted(
        [rows[0], rows[3]].filter((r) => r !== undefined),
        'general',
        period,
      ),
    ).toBeUndefined()
    expect(partCounted(rows, 'mc', period)).toBeUndefined()
  })

  it('counts a 2027 part for a teacher first approved in 2025 (2026 to 2030)', () => {
    const rows = [row('general', '2027-03-01')]
    expect(
      partCounted(rows, 'general', { start: '2026-01-01', end: '2030-12-31' }),
    ).toEqual(rows[0])
    // The derived start would have left it out.
    expect(
      partCounted(rows, 'general', {
        start: periodStart('2030-12-31'),
        end: '2030-12-31',
      }),
    ).toBeUndefined()
  })
})

describe('the health reminder (AC-8)', () => {
  const period = approvalPeriod('2025-01-01', '2026-12-31')

  it('is due in the last six months and unconfirmed after the end', () => {
    expect(healthReminder(undefined, '2027-01-01')).toBeUndefined()
    expect(healthReminder(period, '2026-06-30')).toBeUndefined()
    expect(healthReminder(period, '2026-07-01')).toBe('due')
    expect(healthReminder(period, '2026-12-31')).toBe('due')
    expect(healthReminder(period, '2027-01-01')).toBe('unconfirmed')
  })
})

describe('new approvals (AC-19, AC-20)', () => {
  it('covers the period the day falls in, from 2025, up to the end', () => {
    const p = { start: '2025-01-01', end: '2026-12-31' }
    expect(newApprovalCovers('2025-01-01', p)).toBe(true)
    expect(newApprovalCovers('2026-12-31', p)).toBe(true)
    expect(newApprovalCovers('2024-12-31', p)).toBe(false)
    expect(newApprovalCovers('2027-01-01', p)).toBe(false)
    expect(newApprovalCovers(undefined, p)).toBe(false)
  })

  it('covers a first § 36 period the person is placed in after the day', () => {
    expect(
      newApprovalCovers('2026-03-01', {
        start: '2029-01-01',
        end: '2030-12-31',
      }),
    ).toBe(true)
    expect(
      newApprovalCovers('2025-06-01', {
        start: '2026-01-01',
        end: '2030-12-31',
      }),
    ).toBe(true)
  })

  it('does not reach into the next five year period (the strict reading)', () => {
    expect(
      newApprovalCovers('2025-06-01', {
        start: '2027-01-01',
        end: '2031-12-31',
      }),
    ).toBe(false)
    expect(
      newApprovalCovers('2028-06-01', {
        start: '2027-01-01',
        end: '2031-12-31',
      }),
    ).toBe(true)
  })

  it('takes the earliest faglig leder education as the leader day', () => {
    expect(
      leaderEducationOn([
        {
          kind: 'faglig_leder_training',
          validFrom: '2025-03-01',
          validTo: undefined,
        },
        {
          kind: 'faglig_leder_training',
          validFrom: '2019-05-01',
          validTo: undefined,
        },
        {
          kind: 'first_aid_instructor',
          validFrom: '2010-01-01',
          validTo: undefined,
        },
      ]),
    ).toBe('2019-05-01')
    expect(leaderEducationOn([])).toBeUndefined()
  })

  const status = (
    input: Partial<Parameters<typeof approvalStatus>[0]>,
    today: string,
  ) =>
    approvalStatus(
      {
        role: 'teacher',
        period: group1,
        rows: [],
        activeClasses: [],
        leaderEducationOn: undefined,
        ...input,
      },
      today,
    )
  const states = (s: ReturnType<typeof status>) =>
    s.parts.map((p) => [p.part, p.state])

  it('covers a class group part when every class in it is new', () => {
    expect(
      states(
        status(
          { activeClasses: [cls('BE', '2025-06-01'), cls('B96')] },
          '2026-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['be', 'due'],
    ])
    expect(
      states(
        status(
          {
            activeClasses: [cls('BE', '2025-06-01'), cls('B96', '2025-06-01')],
          },
          '2026-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['be', 'covered'],
    ])
    expect(
      states(
        status(
          { activeClasses: [cls('A1', '2025-06-01'), cls('A2')] },
          '2026-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['mc', 'due'],
    ])
  })

  it('owes the part again in the next five year period', () => {
    expect(
      states(
        status(
          { period: later, activeClasses: [cls('BE', '2025-06-01')] },
          '2031-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['be', 'due'],
    ])
  })

  it('covers the leader part from a leader education in 2025, not 2019', () => {
    expect(
      states(
        status(
          { role: 'faglig_leder', leaderEducationOn: '2025-02-01' },
          '2026-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['leader', 'covered'],
    ])
    expect(
      states(
        status(
          { role: 'faglig_leder', leaderEducationOn: '2019-02-01' },
          '2026-03-01',
        ),
      ),
    ).toEqual([
      ['general', 'due'],
      ['leader', 'due'],
    ])
  })

  it('puts a covered part on hold after the end while the general part is missing', () => {
    const covered = { activeClasses: [cls('BE', '2025-06-01')] }
    expect(states(status(covered, '2027-01-01'))).toEqual([
      ['general', 'missing'],
      ['be', 'on_hold'],
    ])
    expect(
      states(
        status(
          { ...covered, rows: [row('general', '2026-05-01')] },
          '2027-01-01',
        ),
      ),
    ).toEqual([
      ['general', 'done'],
      ['be', 'covered'],
    ])
  })

  it('shows a covered part done when a row counts for it', () => {
    const be = row('be', '2026-04-01')
    expect(
      status(
        { activeClasses: [cls('BE', '2025-06-01')], rows: [be] },
        '2026-05-01',
      ).parts[1],
    ).toEqual({ part: 'be', row: be, state: 'done' })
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
        period: group1,
        rows: [old, now, be],
        activeClasses: [cls('B')],
        leaderEducationOn: undefined,
      },
      '2026-10-18',
    )
    expect(status.period).toEqual({
      start: '2025-01-01',
      end: '2026-12-31',
      healthWindowStart: '2026-07-01',
      warnFrom: '2026-01-01',
    })
    expect(status.health).toBe('due')
    expect(status.parts).toEqual([{ part: 'general', row: now, state: 'done' }])
    expect(status.otherRows).toEqual([be, old])
  })

  it('has no states without a period', () => {
    const status = approvalStatus(
      {
        role: 'faglig_leder',
        period: undefined,
        rows: [],
        activeClasses: [],
        leaderEducationOn: '2025-02-01',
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

describe('forms and date rules (AC-1, AC-5)', () => {
  it('clears the period when no date is sent, and wants both dates otherwise', () => {
    expect(approvalPeriodForm.parse({ memberId, version: 2 })).toEqual({
      memberId,
      version: 2,
    })
    expect(
      approvalPeriodForm.safeParse({ memberId, periodEndsOn: '2026-12-31' })
        .error?.issues[0]?.message,
    ).toBe('period_incomplete')
  })

  it('refuses a start on or after the end', () => {
    expect(
      approvalPeriodFields.safeParse({
        periodStartsOn: '2026-12-31',
        periodEndsOn: '2026-12-31',
      }).error?.issues[0]?.message,
    ).toBe('start_not_before_end')
    expect(
      approvalPeriodFields.safeParse({
        periodStartsOn: '2025-01-01',
        periodEndsOn: '2026-12-31',
      }).success,
    ).toBe(true)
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

  it('bounds the period, and refuses a done date after today', () => {
    const today = '2026-10-18'
    expect(canSetPeriod('2027-01-01', '2031-12-31', today).ok).toBe(true)
    expect(canSetPeriod('2027-01-01', '2046-10-19', today)).toEqual({
      ok: false,
      error: 'invalid_date',
    })
    expect(canSetPeriod('2031-12-31', '2031-12-31', today)).toEqual({
      ok: false,
      error: 'start_not_before_end',
    })
    expect(canRecordDoneOn(today, today).ok).toBe(true)
    expect(canRecordDoneOn('2026-10-19', today)).toEqual({
      ok: false,
      error: 'in_future',
    })
  })

  it('warns about unusual dates without blocking', () => {
    expect(periodWarnings('2025-01-01', '2026-12-31')).toEqual([])
    expect(periodWarnings('2026-01-01', '2030-12-31')).toEqual([])
    // A § 30 (2) extension adds a year.
    expect(periodWarnings('2027-01-01', '2032-12-31')).toEqual([])
    expect(periodWarnings('2025-01-01', '2026-12-30')).toEqual([
      'end_not_new_years_eve',
      'unusual_length',
    ])
    expect(periodWarnings('2024-03-01', '2026-12-31')).toEqual([
      'start_not_new_year',
      'start_before_2025',
      'unusual_length',
    ])
    expect(periodWarnings('2026-01-01', '2026-12-31')).toEqual([
      'unusual_length',
    ])
    expect(periodWarnings('2020-01-01', '2026-12-31')).toEqual([
      'start_before_2025',
      'unusual_length',
    ])
    expect(periodWarnings(undefined, '2026-12-31')).toEqual([])
  })
})
