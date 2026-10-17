import { caseTypes, deviationFoundBy } from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import {
  categoryLabel,
  categoryLabels,
  dayText,
  foundByLabels,
  sectionLabels,
  stepLabels,
  typeLabels,
  whenText,
} from '../../../src/features/cases/labels'

// Spec 0007, AC-15: every registered type, step and section has its Paraglide words.
describe('case labels', () => {
  it('names every registered type, step and section', () => {
    for (const def of Object.values(caseTypes)) {
      expect(typeLabels[def.key], def.key).toBeDefined()
      for (const step of Object.keys(def.steps)) {
        expect(stepLabels[`${def.key}.${step}`], step).toBeDefined()
      }
      for (const section of Object.keys(def.sections)) {
        expect(sectionLabels[`${def.key}.${section}`], section).toBeDefined()
      }
      for (const category of def.categories) {
        expect(categoryLabels[`${def.key}.${category}`], category).toBeDefined()
      }
    }
  })

  it('names every way a deviation is found, and a missing category (spec 0018)', () => {
    for (const key of deviationFoundBy) {
      expect(foundByLabels[key](), key).not.toBe('')
    }
    expect(categoryLabel('deviation', undefined)).toBe('Ikke satt')
    expect(categoryLabel('deviation', 'near_miss')).toBe('Nestenulykke')
  })
})

describe('whenText (spec 0007)', () => {
  const now = new Date('2026-10-03T10:00:00Z')

  it('words today and yesterday with the Oslo time and a "." separator', () => {
    expect(whenText(new Date('2026-10-03T06:12:00Z'), now)).toBe(
      'i dag kl. 08.12',
    )
    expect(whenText(new Date('2026-10-02T12:30:00Z'), now)).toBe(
      'i går kl. 14.30',
    )
  })

  it('counts the day in Oslo, not UTC', () => {
    // 23.30 UTC on 2 October is 01.30 on 3 October in Oslo.
    expect(whenText(new Date('2026-10-02T23:30:00Z'), now)).toBe(
      'i dag kl. 01.30',
    )
  })

  it('gives older days as a date, with the year only for another year', () => {
    expect(whenText(new Date('2026-09-15T10:00:00Z'), now)).toBe(
      '15. september',
    )
    expect(whenText(new Date('2025-10-03T10:00:00Z'), now)).toBe(
      '3. oktober 2025',
    )
    expect(dayText('2026-10-03')).toBe('3. oktober')
  })
})
