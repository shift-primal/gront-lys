import {
  caseFieldsFormFor,
  moveMeetingFormFor,
  newMeetingForm,
  reportDeviationForm,
  reportDeviationFormFor,
  teaReportFormFor,
} from '@gront-lys/core/cases'
import { describe, expect, it } from 'vitest'
import { fieldMessage } from '../../../src/features/cases/form-errors'

// Spec 0007, AC-2 and AC-12: a field's first Zod issue becomes its Bokmål words. The issues come
// from the real core schemas, so a Zod upgrade that renames a code fails here.

const id = '0b6f3c2e-6a1d-4c8e-9f1a-2d3b4c5d6e7f'

function issuesOf(
  result: { success: boolean; error?: { issues: readonly unknown[] } },
  field: string,
): readonly unknown[] {
  return (result.error?.issues ?? []).filter(
    (i) => (i as { path: readonly PropertyKey[] }).path[0] === field,
  )
}

function reportIssues(input: Record<string, unknown>, field: string) {
  return issuesOf(
    reportDeviationForm.safeParse({
      id,
      title: 'Tittel',
      text: 'Tekst',
      ...input,
    }),
    field,
  )
}

describe('fieldMessage on "Meld TEA-avvik" (spec 0021, AC-2, AC-14)', () => {
  const tea = (input: Record<string, unknown>, field: string) =>
    issuesOf(
      teaReportFormFor('2026-10-05').safeParse({
        id,
        category: 'not_registered',
        classCode: 'B',
        studentReference: '40213',
        trainingOn: '2026-10-01',
        foundOn: '2026-10-02',
        foundWhere: 'reporting',
        registrationType: 'ordinary',
        ...input,
      }),
      field,
    )

  it('words each date and elevnummer rule on its own field', () => {
    expect(
      fieldMessage(
        tea({ studentReference: '12345678901' }, 'studentReference'),
      ),
    ).toBe('Skriv elevnummeret, bare tall')
    expect(fieldMessage(tea({ foundOn: '2026-09-30' }, 'foundOn'))).toBe(
      'Datoen kan ikke være før opplæringen',
    )
    expect(
      fieldMessage(tea({ tskReportedOn: '2026-10-02' }, 'tskReportedOn')),
    ).toBe('Opplæringen er ikke meldt inn, så den har ingen innmeldingsdato')
    expect(fieldMessage(tea({ classCode: '' }, 'classCode'))).toBe(
      'Fyll ut dette feltet.',
    )
    // An empty choice or date says what to do with it, not "fill in".
    expect(fieldMessage(tea({ classCode: '' }, 'classCode'), 'choice')).toBe(
      'Velg et av alternativene.',
    )
    expect(fieldMessage(tea({ trainingOn: '' }, 'trainingOn'), 'date')).toBe(
      'Skriv inn en dato.',
    )
    expect(fieldMessage(tea({}, 'trainingOn'))).toBe(undefined)
  })
})

describe('fieldMessage', () => {
  it('asks for the deviation category, and words a date after today (spec 0018, AC-3)', () => {
    expect(fieldMessage(reportIssues({ category: '' }, 'category'))).toBe(
      'Fyll ut dette feltet.',
    )
    const future = reportDeviationFormFor('2026-10-03').safeParse({
      id,
      category: 'other',
      title: 'Tittel',
      text: 'Tekst',
      occurredOn: '2026-10-04',
    })
    expect(fieldMessage(issuesOf(future, 'occurredOn'))).toBe(
      'Datoen kan ikke være frem i tid.',
    )
  })

  it('asks to fill in an empty field (AC-2)', () => {
    expect(fieldMessage(reportIssues({ title: '' }, 'title'))).toBe(
      'Fyll ut dette feltet.',
    )
  })

  it('treats a field of only spaces as empty (AC-2)', () => {
    expect(fieldMessage(reportIssues({ text: '   ' }, 'text'))).toBe(
      'Fyll ut dette feltet.',
    )
  })

  it('names the limit when the text is too long', () => {
    expect(
      fieldMessage(reportIssues({ title: 'a'.repeat(201) }, 'title')),
    ).toBe('Teksten er for lang. Bruk høyst 200 tegn.')
  })

  it('asks for the reason when a set due date moves without one (AC-12)', () => {
    const form = caseFieldsFormFor({ dueOn: '2026-10-10' })
    const result = form.safeParse({
      ownerMemberId: id,
      dueOn: '2026-10-20',
      reason: '',
    })
    expect(fieldMessage(issuesOf(result, 'reason'))).toBe(
      'Fyll ut dette feltet.',
    )
  })

  it('falls back to "check this field" for any other issue', () => {
    expect(fieldMessage(reportIssues({ severity: 'enorm' }, 'severity'))).toBe(
      'Sjekk dette feltet.',
    )
  })

  it('reads a custom issue that is not "required" as the fallback', () => {
    expect(
      fieldMessage(reportIssues({ title: 'nul\u0000tegn' }, 'title')),
    ).toBe('Sjekk dette feltet.')
  })

  it('shows nothing when the field has no errors', () => {
    expect(fieldMessage([])).toBeUndefined()
  })

  it('skips entries that are not issue objects and words the first real one', () => {
    expect(fieldMessage([undefined, null, 'oops', { code: 'too_small' }])).toBe(
      'Fyll ut dette feltet.',
    )
  })

  it('shows nothing when no entry is an issue object', () => {
    expect(fieldMessage([null, 'oops', 3])).toBeUndefined()
  })

  it('uses only the first issue when a field has several', () => {
    expect(
      fieldMessage([{ code: 'too_small' }, { code: 'too_big', maximum: 5 }]),
    ).toBe('Fyll ut dette feltet.')
  })

  it('does not name a limit when the too long issue carries none', () => {
    expect(fieldMessage([{ code: 'too_big' }])).toBe('Sjekk dette feltet.')
  })
})

describe('fieldMessage on "Nytt møte" (spec 0020, AC-3)', () => {
  const meetingIssues = (input: Record<string, unknown>, field: string) =>
    issuesOf(
      newMeetingForm.safeParse({
        id,
        category: 'guidance',
        participantMemberIds: [id],
        dueOn: '2026-10-20',
        startsAt: '09:00',
        durationMinutes: '60',
        title: 'Veiledning 20.10.2026',
        ...input,
      }),
      field,
    )

  it('asks for a participant, a time and a duration', () => {
    expect(
      fieldMessage(
        meetingIssues({ participantMemberIds: [] }, 'participantMemberIds'),
      ),
    ).toBe('Velg minst én deltaker.')
    expect(fieldMessage(meetingIssues({ startsAt: '' }, 'startsAt'))).toBe(
      'Fyll ut dette feltet.',
    )
    expect(
      fieldMessage(meetingIssues({ durationMinutes: '' }, 'durationMinutes')),
    ).toBe('Fyll ut dette feltet.')
  })

  it('says "check this field" for a duration out of range or a time that is not one', () => {
    for (const durationMinutes of ['10', '481']) {
      expect(
        fieldMessage(meetingIssues({ durationMinutes }, 'durationMinutes')),
      ).toBe('Sjekk dette feltet.')
    }
    expect(fieldMessage(meetingIssues({ startsAt: '25:00' }, 'startsAt'))).toBe(
      'Sjekk dette feltet.',
    )
  })
})

describe('fieldMessage for "Flytt møtet" (spec 0020, AC-7)', () => {
  const move = (dueOn: string, reason = '') =>
    moveMeetingFormFor({
      dueOn: '2026-10-03',
      held: true,
      today: '2026-10-03',
    }).safeParse({
      dueOn,
      startsAt: '09:00',
      durationMinutes: '60',
      place: '',
      purpose: '',
      reason,
    })

  it('words a date after today on a held meeting, and asks why a date moves', () => {
    expect(fieldMessage(issuesOf(move('2026-10-04', 'Ny dato'), 'dueOn'))).toBe(
      'Møtet er ikke holdt ennå.',
    )
    expect(fieldMessage(issuesOf(move('2026-10-01'), 'reason'))).toBe(
      'Fyll ut dette feltet.',
    )
    expect(move('2026-10-03').success).toBe(true)
  })
})
