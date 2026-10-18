import { describe, expect, it } from 'vitest'
import {
  gapKinds,
  gapText,
  ruleWords,
} from '../../../src/features/readiness/words.ts'

// Spec 0022, AC-5, AC-6, AC-8: every gap kind and rule has its words, with the class, name and
// date filled in.
describe('the readiness words', () => {
  const gap = (kind: (typeof gapKinds)[number], name?: string) => ({
    kind,
    tone: 'danger' as const,
    rule: 'tlf_18' as const,
    fix: undefined,
    name,
    classLabel: 'Klasse B',
    date: '2026-06-30',
    part: 'general' as const,
  })

  it('words every gap kind with its values', () => {
    for (const kind of gapKinds) {
      const text = gapText(gap(kind))
      expect(text, kind).not.toBe('')
      expect(text, kind).not.toContain('{')
    }
    expect(gapText(gap('authorisation_expired'))).toBe(
      'Godkjenningen i Klasse B er utløpt 30. juni 2026',
    )
    // Spec 0023, AC-7 to AC-9.
    expect(gapText(gap('continuing_education_due'))).toBe(
      'Generell del (5 dager) er ikke registrert som fullført. Fristen er 30. juni 2026',
    )
    expect(gapText(gap('health_missing'))).toBe(
      'Helseattesten ble ikke levert i perioden som sluttet 30. juni 2026',
    )
  })

  it('names the area holder when one lacks the cover', () => {
    expect(gapText(gap('not_covered', 'Kari Nordmann'))).toBe(
      'Kari Nordmann er faglig medansvarlig, men mangler gyldig godkjenning i Klasse B',
    )
  })

  it('cites the paragraph for every rule', () => {
    for (const words of Object.values(ruleWords)) {
      expect(words()).toMatch(/forskriften § \d/)
    }
  })
})
