import {
  caseListStatuses,
  caseStages,
  followUpListDues,
  followUpListPresetKeys,
  followUpListPresets,
  followUpListStatuses,
} from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import {
  ageText,
  deviationListSearch,
  followUpDueWords,
  followUpFiltersOf,
  followUpListSearch,
  followUpPresetWords,
  followUpSearchOf,
  followUpStatusWords,
  nameText,
  severityFilterWord,
  stageTones,
  statusFilterWords,
} from '../../../src/features/cases/list-words'
import { stringifySearch } from '../../../src/features/shell/search-params'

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

// Spec 0019, AC-12: the follow up list's words, its URL and its presets' URLs.
describe('the follow up list words and URL', () => {
  const plain = {
    status: undefined,
    involving: undefined,
    ansvarlig: undefined,
    kontroll: undefined,
    frist: undefined,
    category: undefined,
  }

  it('words every status, "Frist" and preset', () => {
    expect(followUpListStatuses.map((s) => followUpStatusWords[s]())).toEqual([
      'Åpne',
      'Ikke startet',
      'Under arbeid',
      'Til kontroll',
      'Lukket',
      'Avbrutt',
      'Alle',
    ])
    expect(followUpListDues.map((d) => followUpDueWords[d]())).toEqual([
      'Forfalt',
      'Neste 7 dager',
      'Alle',
    ])
    expect(followUpListPresetKeys.map((k) => followUpPresetWords[k]())).toEqual(
      ['Forfalt', 'Mine', 'Til kontroll'],
    )
  })

  it('drops `kontroll=meg` from the URL once the status leaves "Til kontroll"', () => {
    expect(followUpListSearch({ status: 'all', kontroll: 'meg' })).toEqual({
      ...plain,
      status: 'all',
    })
    expect(followUpListSearch({ kontroll: 'meg' })).toEqual(plain)
  })

  it('leaves the defaults out of the URL and drops unknown values', () => {
    expect(followUpListSearch({})).toEqual(plain)
    expect(
      followUpListSearch({
        status: 'open',
        frist: 'all',
        ansvarlig: 'x',
        kontroll: 'deg',
        category: 'near_miss',
      }),
    ).toEqual(plain)
    expect(
      followUpListSearch({
        status: 'for_control',
        involving: 'meg',
        ansvarlig: 'meg',
        kontroll: 'meg',
        frist: 'overdue',
        category: 'equipment',
      }),
    ).toEqual({
      status: 'for_control',
      involving: 'meg',
      ansvarlig: 'meg',
      kontroll: 'meg',
      frist: 'overdue',
      category: 'equipment',
    })
  })

  it('gives the presets the URLs the spec names, per role', () => {
    const urls = (role: 'faglig_leder' | 'teacher') =>
      followUpListPresets(role).map((p) =>
        stringifySearch(followUpSearchOf(p.filters, 'alle')),
      )
    expect(urls('faglig_leder')).toEqual([
      '?frist=overdue',
      '?ansvarlig=meg',
      '?status=for_control',
    ])
    expect(urls('teacher')).toEqual([
      '?frist=overdue',
      '?ansvarlig=meg',
      '?status=for_control&kontroll=meg',
    ])
  })

  it('reads a preset URL back to its filters', () => {
    for (const preset of followUpListPresets('teacher')) {
      expect(followUpFiltersOf(followUpSearchOf(preset.filters))).toEqual(
        preset.filters,
      )
    }
  })

  it('leaves "Gjelder" out only when it is the viewer’s default', () => {
    const filters = followUpFiltersOf({ involving: 'meg' })
    expect(followUpSearchOf(filters, 'meg').involving).toBeUndefined()
    expect(followUpSearchOf(filters, 'alle').involving).toBe('meg')
  })
})
