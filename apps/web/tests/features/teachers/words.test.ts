import {
  competenceKinds,
  continuingEducationParts,
} from '@gront-lys/core/people'
import { describe, expect, it } from 'vitest'
import { teachingMarkers } from '../../../src/features/teachers/teacher-list.tsx'
import {
  areaWord,
  authorisationRefusalText,
  authorisationStateWord,
  healthStateWord,
  kindWord,
  partWord,
  periodText,
  refusalText,
  shownText,
  statusWord,
  teacherFieldError,
} from '../../../src/features/teachers/words.ts'

// Spec 0013: the words the list and card show, never a code.
describe('teacher words', () => {
  it('says the employment status in bokmål (AC-2)', () => {
    expect(statusWord('active').text).toBe('Aktiv')
    expect(statusWord('substitute').text).toBe('Vikar')
    expect(statusWord('left').text).toBe('Sluttet')
  })

  it('says Mangler or Skal leveres beside a health delivery (spec 0023, AC-13)', () => {
    expect(healthStateWord('missing')).toEqual({
      text: 'Mangler',
      tone: 'danger',
    })
    expect(healthStateWord('due')).toEqual({
      text: 'Skal leveres',
      tone: 'warning',
    })
    expect(healthStateWord('done')).toBeUndefined()
    expect(healthStateWord(undefined)).toBeUndefined()
  })

  it('names every etterutdanning part with its days (spec 0023, AC-4)', () => {
    for (const part of continuingEducationParts) {
      expect(partWord(part), part).toMatch(/\(\d dager\)$/)
    }
    expect(partWord('heavy')).toBe('Klasse C og D (2 dager)')
  })

  it('words the employment period, or Ikke registrert (AC-4)', () => {
    expect(periodText('2020-08-01', undefined)).toBe('Fra 1. august 2020')
    expect(periodText('2020-08-01', '2026-10-14')).toBe(
      'Fra 1. august 2020 til 14. oktober 2026',
    )
    expect(periodText(undefined, undefined)).toBe('Ikke registrert')
  })

  it('has a word for every competence kind (AC-11)', () => {
    for (const kind of competenceKinds) {
      expect(kindWord(kind)).not.toMatch(/_/)
    }
    expect(kindWord('first_aid_instructor')).toBe(
      'Instruktørgodkjenning i førstehjelp (Norsk Førstehjelpsråd)',
    )
  })

  it('turns the refusals into the spec words', () => {
    expect(refusalText('stale')).toBe(
      'Noen andre har endret lærerkortet mens du skrev. Last inn siden på nytt.',
    )
    expect(refusalText('read_only')).toBe(
      'Skolen er avsluttet. Ingenting kan endres.',
    )
    expect(refusalText('deputy_areas_open')).toBe(
      'Avslutt ansvarsområdene først',
    )
    expect(refusalText('not_allowed')).toBe('Dette kan du ikke gjøre her.')
  })

  it('maps field issues to their words (AC-6, AC-8, AC-17)', () => {
    expect(
      teacherFieldError('employedTo', [
        { code: 'custom', message: 'end_required' },
      ]),
    ).toBe('Fyll ut når personen sluttet')
    expect(
      teacherFieldError('employedTo', [
        { code: 'custom', message: 'end_before_start' },
      ]),
    ).toBe('Sluttdatoen kan ikke være før startdatoen')
    expect(teacherFieldError('mobile', [{ code: 'invalid_format' }])).toBe(
      'Ugyldig telefonnummer',
    )
    expect(teacherFieldError('validFrom', [{ code: 'custom' }])).toBe(
      'Ugyldig dato',
    )
    expect(teacherFieldError('mobile', [])).toBeUndefined()
  })

  it('marks the teaching switches that are on, and a missing first aid approval (AC-2, AC-10)', () => {
    const none = {
      tgk: false,
      tim: false,
      firstAid: false,
      firstAidMissing: false,
    }
    expect(teachingMarkers(none)).toEqual([])
    expect(
      teachingMarkers({
        tgk: true,
        tim: true,
        firstAid: true,
        firstAidMissing: true,
      }).map((marker) => marker.text),
    ).toEqual(['TGK', 'TIM', 'Førstehjelp (mangler godkjenning)'])
    expect(
      teachingMarkers({ ...none, firstAid: true }).map((marker) => marker.text),
    ).toEqual(['Førstehjelp'])
  })

  it('words every class authorisation state (spec 0015, AC-2, AC-6)', () => {
    expect(authorisationStateWord('waiting', undefined).text).toBe(
      'Venter på kontroll',
    )
    expect(authorisationStateWord('expired', undefined)).toEqual({
      text: 'Utløpt',
      tone: 'danger',
    })
    expect(authorisationStateWord('expiring', undefined).text).toBe(
      'Utløper snart',
    )
    expect(authorisationStateWord('valid', undefined).tone).toBe('ok')
    expect(authorisationStateWord('ended', '2026-10-16').text).toBe(
      'Avsluttet 16. oktober 2026',
    )
  })

  it('words what was shown and the dialogs’ issues (spec 0015, AC-4)', () => {
    expect(shownText('svv', undefined)).toBe('sett hos Statens vegvesen (TSK)')
    expect(shownText('other', 'Attest')).toBe('annen dokumentasjon: Attest')
    expect(authorisationRefusalText('in_future')).toBe(
      'Datoen kan ikke være frem i tid',
    )
    expect(authorisationRefusalText('stale')).toMatch(/Noen andre/)
    expect(authorisationRefusalText('before_check_date')).toBe(
      'Godkjenningen må gjelde på kontrolldatoen',
    )
    expect(authorisationRefusalText('before_check')).toBe(
      'Datoen kan ikke være før siste kontroll',
    )
    expect(authorisationRefusalText('has_checks')).toMatch(/Avslutt den/)
    expect(areaWord('mc')).toBe('MC (A1, A2, A)')
    expect(areaWord('tractor')).toBe('Traktor (T)')
  })
})
