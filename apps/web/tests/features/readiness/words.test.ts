import { m } from '@gront-lys/i18n/messages'
import { describe, expect, it } from 'vitest'
import {
  gapKinds,
  gapText,
  ruleWords,
} from '../../../src/features/readiness/words.ts'

// Spec 0022, AC-5, AC-6, AC-8: every gap kind and rule has its words, with the class, name and
// date filled in.
describe('the readiness words', () => {
  const gap = (kind: (typeof gapKinds)[number], name?: string, count = 2) => ({
    kind,
    tone: 'danger' as const,
    rule: 'tlf_18' as const,
    fix: undefined,
    name,
    classLabel: 'Klasse B',
    date: '2026-06-30',
    part: 'general' as const,
    year: 2026,
    count,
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
    expect(gapText(gap('health_unconfirmed'))).toBe(
      'Perioden sluttet 30. juni 2026. Sjekk på Din side hos Statens vegvesen at personen er regodkjent, og registrer den nye perioden.',
    )
  })

  // Spec 0025, AC-14.
  it('words the missing plan line with its year and cites § 6-6 (2)', () => {
    expect(gapText(gap('plan_line_missing'))).toBe(
      'Har ingen linje i årsplanen for 2026',
    )
    expect(ruleWords.tof_6_6_2()).toContain(
      'trafikkopplæringsforskriften § 6-6 (2)',
    )
  })

  // Spec 0038, AC-13.
  it('counts the changes for Statens vegvesen and cites § 5-3 (6) and (7)', () => {
    expect(gapText(gap('change_notice_overdue', undefined, 1))).toBe(
      '1 endring skulle vært meldt til Statens vegvesen',
    )
    expect(gapText(gap('change_notice_due', undefined, 3))).toBe(
      '3 endringer skal meldes til Statens vegvesen',
    )
    expect(ruleWords.tof_5_3_6()).toContain('§ 5-3 (6) og (7)')
  })

  it('names a medansvarlig only in a class one may cover (tof § 6-6 (5))', () => {
    expect(gapText(gap('not_covered'))).toBe(
      'Ingen faglig leder med gyldig godkjenning i Klasse B',
    )
    expect(
      gapText({
        ...gap('not_covered'),
        classLabel: 'Klasse A',
        inDeputyArea: true,
      }),
    ).toBe(
      'Ingen faglig leder eller medansvarlig med gyldig godkjenning i Klasse A',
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

  // Spec 0023, AC-11 and AC-12: the new rules cite their paragraph, and the scope note names
  // what the board now checks.
  it('words the approval period rules and lists them in the scope note', () => {
    expect(ruleWords.tlf_21()).toContain('§ 18 (6), § 20 og § 21 (1)')
    expect(ruleWords.tlf_19_1()).toContain('§ 19 (1) og § 23')
    expect(ruleWords.tlf_19_2()).toContain('§ 19 (2) og § 24')
    expect(ruleWords.tlf_19_3()).toContain('§ 19 (3) og § 25')
    expect(ruleWords.tlf_18()).toContain('§ 18 og § 36')
    expect(m.readiness_scope_note()).toContain(
      'godkjenningsperiode, helseattest, etterutdanning',
    )
  })
})
