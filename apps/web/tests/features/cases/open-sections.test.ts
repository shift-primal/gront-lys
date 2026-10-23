import { caseTypes } from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import { opensAtStep } from '#/features/cases/open-sections'

describe('opensAtStep (spec 0032, AC-17)', () => {
  it('opens no work section of a deviation that is only reported', () => {
    for (const key of ['facts', 'statements', 'parties', 'assessment']) {
      expect(opensAtStep('deviation', 'reported', key)).toBe(false)
    }
    expect(opensAtStep('deviation', 'reported', 'conclusion')).toBe(false)
  })

  it('opens the work sections while a deviation is handled', () => {
    expect(opensAtStep('deviation', 'handling', 'facts')).toBe(true)
    expect(opensAtStep('deviation', 'handling', 'conclusion')).toBe(true)
  })

  it('opens a meeting’s plan before it is held and its minutes after', () => {
    expect(opensAtStep('meeting', 'planned', 'agenda')).toBe(true)
    expect(opensAtStep('meeting', 'planned', 'minutes')).toBe(false)
    expect(opensAtStep('meeting', 'held', 'minutes')).toBe(true)
    expect(opensAtStep('meeting', 'held', 'agenda')).toBe(false)
  })

  it('follows the registry for a kind that names its section steps', () => {
    expect(opensAtStep('tea_deviation', 'reported', 'triage')).toBe(true)
    expect(opensAtStep('tea_deviation', 'reported', 'correction')).toBe(false)
    expect(opensAtStep('tea_deviation', 'correcting', 'correction')).toBe(true)
  })

  it('opens nothing on a cancelled case', () => {
    for (const def of Object.values(caseTypes)) {
      for (const key of Object.keys(def.sections)) {
        expect(opensAtStep(def.key, 'cancelled', key)).toBe(false)
      }
    }
  })
})
