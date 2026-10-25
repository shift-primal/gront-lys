import { describe, expect, it } from 'vitest'
import { weekdayHint } from '../../../src/features/tea/weekday-hint'

// Issue 237: "Kurset på lørdag" was typed on a Monday date and printed "I tide".
describe('the weekday under a TEA date field', () => {
  it('names the weekday of a whole date', () => {
    expect(weekdayHint('2026-08-17')).toBe('Ukedag: mandag.')
    expect(weekdayHint('2026-08-15')).toBe('Ukedag: lørdag.')
  })

  it('says nothing for an empty or partial date', () => {
    expect(weekdayHint('')).toBe(undefined)
    expect(weekdayHint('2026-08')).toBe(undefined)
    expect(weekdayHint('2026-02-31')).toBe(undefined)
  })
})
