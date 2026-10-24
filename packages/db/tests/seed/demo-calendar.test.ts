import { addDays } from '@gront-lys/core/oslo'
import { describe, expect, it } from 'vitest'
import {
  at,
  demoCalendar,
  resolveDay,
  weekendShift,
} from '../../src/seed/demo-calendar.ts'
import { storyHospiteringer, storyPlans } from '../../src/seed/demo-story.ts'

describe('the demo calendar (spec 0039, AC-2)', () => {
  it('puts the MC season in this year from 16 August, else last year', () => {
    expect(demoCalendar('2026-08-15').seasonYear).toBe(2025)
    expect(demoCalendar('2026-08-16').seasonYear).toBe(2026)
    expect(demoCalendar('2027-01-04')).toMatchObject({
      year: 2027,
      lastYear: 2026,
      seasonYear: 2026,
    })
  })

  it('starts Jonas 75 days ago, moved back to 21 November from 22 November to 22 January', () => {
    expect(demoCalendar('2026-10-24').jonasStart).toBe('2026-08-10')
    // 75 days before: 18 November, 27 November, 4 January and 23 January.
    expect(demoCalendar('2026-02-01').jonasStart).toBe('2025-11-18')
    expect(demoCalendar('2026-02-10').jonasStart).toBe('2025-11-21')
    expect(demoCalendar('2026-03-20').jonasStart).toBe('2025-11-21')
    expect(demoCalendar('2026-04-08').jonasStart).toBe('2026-01-23')
  })

  it('starts Jonas on a weekday, never on the plan’s lock date', () => {
    // 21 November 2026 is a Saturday: back to Friday 20 November.
    expect(demoCalendar('2027-02-04').jonasStart).toBe('2026-11-20')
    // 23 January 2027 is a Saturday: the Friday is 22 January, so on to Monday 25 January.
    expect(demoCalendar('2027-04-08').jonasStart).toBe('2027-01-25')
    for (let day = '2026-01-01'; day < '2036-01-01'; day = addDays(day, 1)) {
      const start = demoCalendar(day).jonasStart
      const weekday = new Date(`${start}T00:00:00Z`).getUTCDay()
      expect(weekday === 0 || weekday === 6, `${day}: ${start}`).toBe(false)
      expect(start.slice(5) >= '01-23', `${day}: ${start}`).toBe(true)
      expect(start.slice(5) <= '11-21', `${day}: ${start}`).toBe(true)
    }
  })

  it('counts Jonas’s first hospitering before last year’s plan is closed', () => {
    // Both days move off a weekend, so check every seed day for ten years, the review's case
    // first: Jonas starting around 21 November 2026, with 12 December a Saturday.
    const count = storyHospiteringer.find((h) => h.key === 'nord-hosp-jonas')
      ?.count?.at
    const close = storyPlans.find((p) => p.year === 'last')?.close
    if (!count || !close) throw new Error('story changed')
    const days = ['2027-02-04', '2027-02-10']
    for (let day = '2026-01-01'; day < '2036-01-01'; day = addDays(day, 1)) {
      days.push(day)
    }
    for (const day of days) {
      const cal = demoCalendar(day)
      if (Number(cal.jonasStart.slice(0, 4)) !== cal.lastYear) continue
      const counted = at(resolveDay(count.day, cal), count.time)
      const closed = at(resolveDay(close.day, cal), close.time)
      expect(counted < closed, `${day}: counted ${counted.toISOString()}`).toBe(
        true,
      )
    }
  })

  it('resolves each kind of story day', () => {
    const cal = demoCalendar('2026-10-21')
    expect(resolveDay({ daysAgo: 1 }, cal)).toBe('2026-10-20')
    expect(resolveDay({ year: 'last', month: 3, day: 11 }, cal)).toBe(
      '2025-03-11',
    )
    expect(resolveDay({ year: 'season', month: 6, day: 4 }, cal)).toBe(
      '2026-06-04',
    )
    expect(resolveDay({ fromJonas: 4 }, cal)).toBe('2026-08-11')
  })

  it('moves a weekend day to the Monday after, unless that is after today', () => {
    // Today is Saturday 24 October 2026.
    const cal = demoCalendar('2026-10-24')
    expect(resolveDay({ daysAgo: 6 }, cal)).toBe('2026-10-19')
    expect(resolveDay({ daysAgo: 7 }, cal)).toBe('2026-10-19')
    expect(resolveDay({ daysAgo: 1 }, cal)).toBe('2026-10-23')
    expect(resolveDay({ daysAgo: 0 }, cal)).toBe('2026-10-24')
    // Never after today, for any day before it.
    for (let d = 0; d < 400; d += 1) {
      expect(resolveDay({ daysAgo: d }, cal) <= cal.today).toBe(true)
    }
  })

  it('reads a time as Oslo time, summer and winter', () => {
    expect(at('2026-10-24', '16:30').toISOString()).toBe(
      '2026-10-24T14:30:00.000Z',
    )
    expect(at('2026-12-01', '08:00').toISOString()).toBe(
      '2026-12-01T07:00:00.000Z',
    )
  })
})

describe('the weekend shift of a story item (spec 0039, AC-2)', () => {
  it('keeps "the day after" a report moved to Monday the day after', () => {
    // Today is Saturday 24 October 2026; 6 days ago is Sunday 18 October.
    const cal = demoCalendar('2026-10-24')
    const shift = weekendShift({ daysAgo: 6 }, cal)
    expect(shift).toBe(1)
    expect(resolveDay({ daysAgo: 6 }, cal, shift)).toBe('2026-10-19')
    expect(resolveDay({ daysAgo: 5 }, cal, shift)).toBe('2026-10-20')
    // A shift never takes a day past today, and leaves fixed days alone.
    expect(resolveDay({ daysAgo: 0 }, cal, 2)).toBe('2026-10-24')
    expect(resolveDay({ year: 'last', month: 3, day: 11 }, cal, 2)).toBe(
      '2025-03-11',
    )
    expect(weekendShift({ daysAgo: 1 }, cal)).toBe(0)
  })
})
