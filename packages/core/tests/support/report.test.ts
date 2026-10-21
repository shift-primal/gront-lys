import { describe, expect, it } from 'vitest'
import {
  problemReportSchema,
  reportAllowed,
  reportLimit,
  reportWindowMs,
} from '../../src/support/report.ts'

const valid = {
  text: 'Knappen gjør ingenting',
  path: '/s/a/innboks',
  wantsReply: false,
}

describe('problemReportSchema (spec 0031, AC-2, AC-4)', () => {
  it('trims the text and keeps the path', () => {
    const parsed = problemReportSchema.parse({ ...valid, text: '  feil  ' })
    expect(parsed).toEqual({ ...valid, text: 'feil' })
  })

  it('refuses empty and over 2000 characters', () => {
    expect(
      problemReportSchema.safeParse({ ...valid, text: '   ' }).success,
    ).toBe(false)
    expect(
      problemReportSchema.safeParse({ ...valid, text: 'a'.repeat(2000) })
        .success,
    ).toBe(true)
    expect(
      problemReportSchema.safeParse({ ...valid, text: 'a'.repeat(2001) })
        .success,
    ).toBe(false)
  })

  it('takes a path only, never a query string or fragment', () => {
    for (const path of [
      '/konto?hendelser=x',
      '/invitasjon#t=abc',
      'konto',
      'https://x.no/',
      '',
    ]) {
      expect(problemReportSchema.safeParse({ ...valid, path }).success).toBe(
        false,
      )
    }
    expect(problemReportSchema.safeParse({ ...valid, path: '/' }).success).toBe(
      true,
    )
    expect(
      problemReportSchema.safeParse({ ...valid, path: `/${'a'.repeat(500)}` })
        .success,
    ).toBe(false)
  })
})

describe('reportAllowed (spec 0031, AC-6)', () => {
  const now = new Date('2026-10-21T12:00:00Z')
  const ago = (ms: number) => new Date(now.getTime() - ms)

  it('allows up to the limit inside the window', () => {
    const sent = Array.from({ length: reportLimit - 1 }, (_, i) =>
      ago(i * 1000),
    )
    expect(reportAllowed(sent, now).ok).toBe(true)
    expect(reportAllowed([...sent, ago(5000)], now).ok).toBe(false)
  })

  it('forgets reports older than the window', () => {
    const old = Array.from({ length: reportLimit }, () => ago(reportWindowMs))
    const answer = reportAllowed(old, now)
    expect(answer.ok).toBe(true)
    expect(answer.recent).toEqual([])
  })
})
