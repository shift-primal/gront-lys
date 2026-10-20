import { describe, expect, it } from 'vitest'
import { planSearch } from '../../../src/features/planning/search.ts'
import {
  executionsText,
  periodText,
  planFieldError,
  refusalText,
  statusBadge,
} from '../../../src/features/planning/words.ts'

// Spec 0025: the plan page's words and its URL (AC-3, AC-12, AC-13).
describe('the plan page words', () => {
  it('words each period as the line shows it', () => {
    expect(periodText({ kind: 'month', month: 3 })).toBe('Mars')
    expect(periodText({ kind: 'months', from: 3, to: 6 })).toBe('Mars til juni')
    expect(periodText({ kind: 'half', half: 1 })).toBe('1. halvår')
    expect(periodText({ kind: 'half', half: 2 })).toBe('2. halvår')
  })

  it('counts days late and executions in the singular and plural', () => {
    expect(statusBadge('overdue', 1).text).toBe('1 dag forsinket')
    expect(statusBadge('overdue', 2)).toEqual({
      text: '2 dager forsinket',
      tone: 'danger',
    })
    expect(statusBadge('left', undefined).text).toBe('Sluttet')
    expect(executionsText(1)).toBe('Gjennomført 1 gang')
    expect(executionsText(3)).toBe('Gjennomført 3 ganger')
  })

  it('words every refusal, the year where it names one', () => {
    expect(refusalText('plan_exists', 2027)).toBe(
      'Det finnes allerede en årsplan for 2027.',
    )
    expect(refusalText('line_left', 2027)).toBe('Læreren har sluttet.')
    expect(refusalText('something_else', 2027)).not.toBe('something_else')
    expect(
      planFieldError([{ code: 'custom', message: 'period_reversed' }], 2027),
    ).toBe('Til måned kan ikke være før fra måned.')
  })
})

describe('the plan page URL', () => {
  it('keeps a valid year, teacher and status, and drops the rest', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(planSearch({ ar: 2027, laerer: id, status: 'forsinket' })).toEqual({
      ar: 2027,
      laerer: id,
      status: 'forsinket',
    })
    expect(planSearch({ ar: 1999, laerer: 'x', status: 'alle' })).toEqual({
      ar: undefined,
      laerer: undefined,
      status: undefined,
    })
  })
})
