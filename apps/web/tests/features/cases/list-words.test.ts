import { caseListStatuses, caseStages } from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import {
  ageText,
  deviationListSearch,
  nameText,
  severityFilterWord,
  stageTones,
  statusFilterWords,
} from '../../../src/features/cases/list-words'

// Spec 0018, AC-13, AC-14: the list's words and its URL.
describe('the deviation list words', () => {
  it('words every status filter and tones every stage', () => {
    expect(caseListStatuses.map((s) => statusFilterWords[s]())).toEqual([
      'Åpne',
      'Meldt',
      'Under behandling',
      'Lukket',
      'Avbrutt',
      'Alle',
    ])
    for (const stage of caseStages) expect(stageTones[stage]).toBeDefined()
  })

  it('words the age in calendar days', () => {
    expect(ageText(0)).toBe('I dag')
    expect(ageText(1)).toBe('1 dag')
    expect(ageText(12)).toBe('12 dager')
  })

  it('says "Navn fjernet" for a member with no name, and "Ikke satt" for no level', () => {
    expect(nameText(undefined)).toBe('Navn fjernet')
    expect(nameText('Kari Lærer')).toBe('Kari Lærer')
    expect(severityFilterWord('_none')).toBe('Ikke satt')
    expect(severityFilterWord('high')).toBe('Høy')
  })
})

describe('deviationListSearch', () => {
  it('leaves the defaults out of the URL', () => {
    expect(deviationListSearch({})).toEqual({
      status: undefined,
      severity: undefined,
      class: undefined,
      category: undefined,
    })
    expect(deviationListSearch({ status: 'open' }).status).toBeUndefined()
  })

  it('keeps known values, and drops unknown ones to their default', () => {
    expect(
      deviationListSearch({
        status: 'closed',
        severity: ['critical', 'nope'],
        class: '_none',
        category: 'near_miss',
      }),
    ).toEqual({
      status: 'closed',
      severity: ['critical'],
      class: '_none',
      category: 'near_miss',
    })
    expect(
      deviationListSearch({ status: 'x', class: 7, category: 'x' }),
    ).toEqual({
      status: undefined,
      severity: undefined,
      class: undefined,
      category: undefined,
    })
  })
})
