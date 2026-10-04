import { describe, expect, it } from 'vitest'
import {
  caseFieldsDiff,
  caseFieldsForm,
  caseFieldsFormFor,
  dueNeedsReason,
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

describe('caseFieldsDiff and the due date reason (AC-12, AC-13)', () => {
  const owner = '0199a1b2-0000-7000-8000-000000000002'
  const base = {
    severity: 'low' as const,
    ownerMemberId: id,
    dueOn: '2026-10-10',
  }

  it('sends only the fields that differ from where the person started', () => {
    expect(
      caseFieldsDiff(base, { ...base, severity: 'high', reason: undefined }),
    ).toEqual({ severity: 'high' })
    expect(caseFieldsDiff(base, { ...base, reason: 'ikke brukt' })).toEqual({})
  })

  it('clears with null and carries the reason only for a moved due date', () => {
    expect(
      caseFieldsDiff(base, {
        ownerMemberId: owner,
        severity: undefined,
        dueOn: undefined,
        reason: 'Venter på svar',
      }),
    ).toEqual({
      ownerMemberId: owner,
      severity: null,
      dueOn: null,
      reason: 'Venter på svar',
    })
  })

  it('never undoes what someone else changed after a stale answer', () => {
    // The other person gave the case to `owner`; this form still shows the old owner.
    const mine = { ...base, severity: 'critical' as const, reason: undefined }
    expect(caseFieldsDiff(base, mine)).toEqual({ severity: 'critical' })
  })

  it('asks for a reason only when a due date that was set moves or clears', () => {
    const form = caseFieldsFormFor(base)
    const moved = form.safeParse({ ownerMemberId: id, dueOn: '2026-10-20' })
    expect(moved.success).toBe(false)
    expect(moved.error?.issues.map((i) => [i.path[0], i.code])).toEqual([
      ['reason', 'custom'],
    ])
    expect(
      form.safeParse({ ownerMemberId: id, dueOn: '', reason: 'Saken er løst' })
        .success,
    ).toBe(true)
    expect(
      form.safeParse({ ownerMemberId: id, dueOn: '2026-10-10' }).success,
    ).toBe(true)
    expect(
      caseFieldsFormFor({}).safeParse({
        ownerMemberId: id,
        dueOn: '2026-10-20',
      }).success,
    ).toBe(true)
    expect(dueNeedsReason({}, { dueOn: '2026-10-20' })).toBe(false)
  })
})
