import {
  caseTypes,
  deviationFindings,
  deviationFoundBy,
  deviationOutcomes,
  deviationPartyRoles,
} from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import {
  cancelWords,
  categoryLabel,
  categoryLabels,
  createdLine,
  createdTerm,
  dayText,
  entryAddedLabels,
  findingLabels,
  foundByLabels,
  movedOpenLabel,
  outcomeLabels,
  partyRoleLabels,
  personRoleLabel,
  sectionLabels,
  sectionRequiredLabels,
  sectionRequiredText,
  sectionSavedLabels,
  stepLabels,
  typeGroupLabels,
  typeLabels,
  whenText,
} from '../../../src/features/cases/labels'

// Spec 0007, AC-15: every registered type, step and section has its Paraglide words.
describe('case labels', () => {
  it('names every registered type, step and section', () => {
    for (const def of Object.values(caseTypes)) {
      expect(typeLabels[def.key], def.key).toBeDefined()
      expect(typeGroupLabels[def.key], def.key).toBeDefined()
      for (const step of Object.keys(def.steps)) {
        expect(stepLabels[`${def.key}.${step}`], step).toBeDefined()
      }
      for (const section of Object.keys(def.sections)) {
        expect(sectionLabels[`${def.key}.${section}`], section).toBeDefined()
      }
      for (const category of def.categories) {
        expect(categoryLabels[`${def.key}.${category}`], category).toBeDefined()
      }
      for (const rule of def.sectionRequired) {
        expect(
          sectionRequiredLabels[`${def.key}.${rule.section}`],
          rule.section,
        ).toBeDefined()
      }
    }
  })

  it('says what a close from handling needs, and links to it (spec 0018, AC-11)', () => {
    expect(sectionRequiredText('deviation', 'conclusion')).toEqual({
      line: 'Skriv konklusjonen før du lukker saken.',
      link: 'Gå til konklusjonen',
      task: 'Skriv konklusjonen',
      reason: 'Grunn',
    })
    expect(sectionRequiredText('deviation', 'assessment')).toEqual({
      line: 'Noe må skrives i saken før den kan gå videre. Last siden på nytt for å se hva.',
      link: 'Vurdering',
      task: 'Vurdering',
      reason: 'Grunn',
    })
  })

  it('asks why a hospitering closes without its joint closing (spec 0026, AC-5)', () => {
    expect(sectionRequiredText('hospitering', 'joint_closing')).toEqual({
      line: 'Felles avslutning er ikke skrevet. Skriv den først, eller si hvorfor hospiteringen lukkes uten.',
      link: 'Gå til felles avslutning',
      task: 'Gå til felles avslutning',
      reason: 'Hvorfor lukkes den uten felles avslutning?',
    })
    expect(personRoleLabel('observer', 'hospitering')).toBe('Observatør')
    expect(personRoleLabel('observed', 'hospitering')).toBe('Observert')
    expect(personRoleLabel('reporter', 'hospitering')).toBe(
      'Planla hospiteringen',
    )
  })

  it('names every way a deviation is found, and a missing category (spec 0018)', () => {
    for (const key of deviationFoundBy) {
      expect(foundByLabels[key](), key).not.toBe('')
    }
    expect(categoryLabel('deviation', undefined)).toBe('Ikke satt')
    expect(categoryLabel('deviation', 'near_miss')).toBe('Nestenulykke')
  })
})

describe('the words of the deviation sections (spec 0018, AC-5, AC-7 to AC-10)', () => {
  it('names every party role, finding and outcome', () => {
    for (const key of deviationPartyRoles) {
      expect(partyRoleLabels[key](), key).not.toBe('')
    }
    for (const key of deviationFindings) {
      expect(findingLabels[key](), key).not.toBe('')
    }
    for (const key of deviationOutcomes) {
      expect(outcomeLabels[key](), key).not.toBe('')
    }
    expect(partyRoleLabels.affected_teacher()).toBe('Berørt lærer')
    expect(outcomeLabels.partly_confirmed()).toBe('Delvis bekreftet')
  })

  it('words a timeline line for every entries and document section of every type', () => {
    for (const def of Object.values(caseTypes)) {
      for (const [key, section] of Object.entries(def.sections)) {
        const words =
          section.kind === 'entries' ? entryAddedLabels : sectionSavedLabels
        expect(words[`${def.key}.${key}`], key).toBeDefined()
      }
    }
  })

  it('names the places a person has on a case', () => {
    expect(personRoleLabel('affected', 'deviation')).toBe('Berørt lærer')
    expect(personRoleLabel('reporter', 'deviation')).toBe('Meldte saken')
  })

  it('names who made a meeting or a follow up in their own words (#129)', () => {
    expect(personRoleLabel('reporter', 'meeting')).toBe('Planla møtet')
    expect(personRoleLabel('reporter', 'follow_up')).toBe('Opprettet tiltaket')
    expect(personRoleLabel('reporter', 'tea_deviation')).toBe('Meldte saken')
  })

  it('toasts what a move that keeps the case open did, per type (#129)', () => {
    expect(movedOpenLabel('follow_up')).toBe('Arbeidet med tiltaket er i gang')
    expect(movedOpenLabel('meeting')).toBe('Møtet er markert som gjennomført')
    expect(movedOpenLabel('deviation')).toBe('Saken er under behandling')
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

describe('the first event per type (spec 0019)', () => {
  it('reports a deviation and creates a follow up', () => {
    expect(createdLine('deviation')).toBe('Meldte avviket')
    expect(createdTerm('deviation')).toBe('Meldt av')
    expect(createdLine('follow_up')).toBe('Opprettet tiltaket')
    expect(createdTerm('follow_up')).toBe('Opprettet av')
  })
})

describe('cancelWords (spec 0020, AC-7)', () => {
  it('cancels a meeting with "Avlys møtet" and every other case with "Avbryt saken"', () => {
    const meeting = cancelWords('meeting')
    expect(meeting.action()).toBe('Avlys møtet')
    expect(meeting.warning()).toBe(
      'Møtet forsvinner fra I dag og lagres i historikken som avlyst.',
    )
    expect(meeting.done()).toBe('Møtet er avlyst')
    for (const type of ['deviation', 'follow_up']) {
      expect(cancelWords(type).action()).toBe('Avbryt saken')
      expect(cancelWords(type).done()).toBe('Saken er avbrutt')
    }
  })
})
