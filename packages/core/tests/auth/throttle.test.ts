import { describe, expect, it } from 'vitest'
import {
  retryMinutes,
  throttleVerdict,
  throttleWindowsMs,
  windowIsOver,
} from '../../src/auth/throttle.ts'

const start = Date.UTC(2026, 9, 3, 8, 0)
const minute = 60_000

describe('throttleVerdict (spec 0006, AC-3)', () => {
  it('lets the 10th email and IP attempt through and refuses the 11th', () => {
    expect(
      throttleVerdict('email_ip', { count: 10, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'email_ip',
        { count: 11, windowStart: start },
        start + 4 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 11 * 60, first: true })
  })

  it('marks only the first refusal of a window, for one throttled event', () => {
    const later = throttleVerdict(
      'email_ip',
      { count: 12, windowStart: start },
      start,
    )
    expect(later).toMatchObject({ refused: true, first: false })
  })

  it('refuses the email from every IP past 50', () => {
    expect(
      throttleVerdict('email', { count: 50, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict('email', { count: 51, windowStart: start }, start),
    ).toMatchObject({ refused: true, first: true })
  })

  it('caps reset emails at 3 an hour', () => {
    expect(throttleWindowsMs.reset_email).toBe(60 * minute)
    expect(
      throttleVerdict(
        'reset_email',
        { count: 4, windowStart: start },
        start + 30 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 30 * 60, first: true })
  })

  it('caps email change requests at 3 an hour per account (spec 0014, AC-10)', () => {
    expect(throttleWindowsMs.email_change).toBe(60 * minute)
    expect(
      throttleVerdict('email_change', { count: 3, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'email_change',
        { count: 4, windowStart: start },
        start + 15 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 45 * 60, first: true })
  })

  it("caps a school's invite emails at 50 a day (spec 0010, AC-16)", () => {
    expect(throttleWindowsMs.member_invite).toBe(24 * 60 * minute)
    expect(
      throttleVerdict(
        'member_invite',
        { count: 50, windowStart: start },
        start,
      ),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'member_invite',
        { count: 51, windowStart: start },
        start + 60 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 23 * 60 * 60, first: true })
  })

  it('lets the leader send one reset per member per 15 minutes (spec 0010, AC-12)', () => {
    expect(throttleWindowsMs.member_reset).toBe(15 * minute)
    expect(
      throttleVerdict('member_reset', { count: 1, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'member_reset',
        { count: 2, windowStart: start },
        start + 5 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 10 * 60, first: true })
  })

  it('allows five step up answers per session in 15 minutes (spec 0014, AC-7)', () => {
    expect(throttleWindowsMs.step_up).toBe(15 * minute)
    expect(
      throttleVerdict('step_up', { count: 5, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'step_up',
        { count: 6, windowStart: start },
        start + 3 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 12 * 60, first: true })
  })

  it('allows five password checks per account in 15 minutes (spec 0014, cross check)', () => {
    expect(throttleWindowsMs.password_check).toBe(15 * minute)
    expect(
      throttleVerdict(
        'password_check',
        { count: 5, windowStart: start },
        start,
      ),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'password_check',
        { count: 6, windowStart: start },
        start + 5 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 10 * 60, first: true })
  })

  it('allows ten wrong codes per account and IP in 15 minutes, and 20 an hour per account (spec 0014, AC-3)', () => {
    expect(throttleWindowsMs.code_ip).toBe(15 * minute)
    expect(throttleWindowsMs.code).toBe(60 * minute)
    expect(
      throttleVerdict('code_ip', { count: 10, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'code_ip',
        { count: 11, windowStart: start },
        start + minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 14 * 60, first: true })
    expect(
      throttleVerdict('code', { count: 20, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'code',
        { count: 22, windowStart: start },
        start + 45 * minute,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 15 * 60, first: false })
  })

  it('never answers less than a second to wait', () => {
    expect(
      throttleVerdict(
        'email',
        { count: 60, windowStart: start },
        start + 15 * minute - 10,
      ),
    ).toMatchObject({ retryAfterSeconds: 1 })
  })
})

describe('windowIsOver', () => {
  it('starts a new window 15 minutes after the first sign in attempt', () => {
    expect(windowIsOver('email_ip', start, start + 15 * minute - 1)).toBe(false)
    expect(windowIsOver('email_ip', start, start + 15 * minute)).toBe(true)
  })
})

describe('retryMinutes', () => {
  it.each([
    [1, 1],
    [60, 1],
    [61, 2],
    [899, 15],
  ])('rounds %i seconds up to %i minutes', (seconds, minutes) => {
    expect(retryMinutes(seconds)).toBe(minutes)
  })
})

describe('the invite page throttle (spec 0008, AC-10)', () => {
  it('allows 10 calls a minute per IP, then refuses until the minute is over', () => {
    const start = 1_000_000
    expect(
      throttleVerdict('invite_ip', { count: 10, windowStart: start }, start),
    ).toEqual({ refused: false })
    expect(
      throttleVerdict(
        'invite_ip',
        { count: 11, windowStart: start },
        start + 15_000,
      ),
    ).toEqual({ refused: true, retryAfterSeconds: 45, first: true })
    expect(windowIsOver('invite_ip', start, start + 60_000)).toBe(true)
  })
})
