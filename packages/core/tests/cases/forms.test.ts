import { describe, expect, it } from 'vitest'
import {
  caseFieldsForm,
  moveCaseForm,
  reportDeviationForm,
} from '../../src/cases/forms.ts'

const id = '0199a1b2-0000-7000-8000-000000000001'

describe('reportDeviationForm (spec 0007, AC-1, AC-2)', () => {
  it('takes a title and text, with severity and class optional', () => {
    const parsed = reportDeviationForm.parse({
      id,
      title: ' Glemte speilkontroll ',
      text: 'Elev E-4821',
      severity: '',
      classCode: '',
    })
    expect(parsed).toEqual({
      id,
      title: 'Glemte speilkontroll',
      text: 'Elev E-4821',
      severity: undefined,
      classCode: undefined,
    })
    expect(
      reportDeviationForm.parse({
        id,
        title: 'T',
        text: 'X',
        severity: 'high',
        classCode: 'B',
      }),
    ).toMatchObject({ severity: 'high', classCode: 'B' })
  })

  it('refuses a missing or too long field with the field in the path', () => {
    const result = reportDeviationForm.safeParse({
      id,
      title: '   ',
      text: 'x'.repeat(10001),
    })
    expect(result.success).toBe(false)
    const issues = result.error?.issues.map((i) => [i.path[0], i.code])
    expect(issues).toContainEqual(['title', 'too_small'])
    expect(issues).toContainEqual(['text', 'too_big'])
  })

  it('refuses an unknown severity and an id that is not a uuid', () => {
    expect(
      reportDeviationForm.safeParse({
        id: 'nope',
        title: 'T',
        text: 'X',
        severity: 'huge',
      }).success,
    ).toBe(false)
  })
})

describe('moveCaseForm and caseFieldsForm (AC-10, AC-12)', () => {
  it('reads a blank note as no note', () => {
    expect(moveCaseForm.parse({ note: '   ' })).toEqual({ note: undefined })
    expect(moveCaseForm.parse({ note: ' Ringt eleven ' })).toEqual({
      note: 'Ringt eleven',
    })
    expect(moveCaseForm.safeParse({ note: 'x'.repeat(4001) }).success).toBe(
      false,
    )
  })

  it('reads an empty due date as cleared', () => {
    expect(
      caseFieldsForm.parse({
        ownerMemberId: id,
        dueOn: '',
        severity: 'low',
        reason: '',
      }),
    ).toEqual({
      ownerMemberId: id,
      dueOn: undefined,
      severity: 'low',
      reason: undefined,
    })
    expect(
      caseFieldsForm.safeParse({ ownerMemberId: id, dueOn: '2026-13-01' })
        .success,
    ).toBe(false)
  })
})
