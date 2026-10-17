import { describe, expect, it } from 'vitest'
import {
  deviation,
  deviationAssessmentSchema,
  deviationConclusionSchema,
  deviationPartiesSchema,
  deviationStatementSchema,
  suggestsHigherSeverity,
} from '../../../src/cases/types/deviation.ts'

const member = '0199a1b2-0000-7000-8000-00000000000b'

describe('the deviation sections of spec 0018 (AC-7 to AC-10)', () => {
  it('lists the sections in page order, the new ones for leaders and the owner only', () => {
    expect(Object.keys(deviation.sections)).toEqual([
      'description',
      'facts',
      'statements',
      'parties',
      'assessment',
      'conclusion',
    ])
    for (const key of [
      'statements',
      'parties',
      'assessment',
      'conclusion',
    ] as const) {
      expect(deviation.sections[key].readers, key).toEqual(['leader', 'owner'])
      expect(deviation.sections[key].writers, key).toEqual(['leader', 'owner'])
    }
    expect(deviation.sections.statements).toMatchObject({
      kind: 'entries',
      shareTo: 'affected',
    })
    expect(deviation.sections.parties.kind).toBe('document')
  })

  it('takes a statement with who gave it, and nothing over 4000 characters', () => {
    expect(
      deviationStatementSchema.safeParse({ text: 'Sa nei', givenBy: 'student' })
        .success,
    ).toBe(true)
    expect(
      deviationStatementSchema.safeParse({ text: 'Sa nei', givenBy: 'parent' })
        .success,
    ).toBe(false)
    expect(
      deviationStatementSchema.safeParse({
        text: 'x'.repeat(4001),
        givenBy: 'office',
      }).success,
    ).toBe(false)
  })

  it('takes a member for a teacher or the office, a label for a student or other (AC-8)', () => {
    const ok = deviationPartiesSchema.safeParse({
      parties: [
        { role: 'affected_teacher', memberId: member },
        { role: 'office', memberId: member },
        { role: 'student', label: 'E-4821' },
        { role: 'other', label: 'Foresatt' },
      ],
    })
    expect(ok.success).toBe(true)
    for (const party of [
      { role: 'other_teacher', label: 'Kari' },
      { role: 'other_teacher', memberId: member, label: 'Kari' },
      { role: 'student', memberId: member },
      { role: 'student', label: '' },
      { role: 'student', label: 'x'.repeat(81) },
      { role: 'parent', label: 'Mor' },
      { role: 'office', memberId: 'not-a-uuid' },
    ]) {
      expect(
        deviationPartiesSchema.safeParse({ parties: [party] }).success,
        JSON.stringify(party),
      ).toBe(false)
    }
  })

  it('takes at most 20 parties', () => {
    const party = { role: 'student', label: 'E-1' }
    expect(
      deviationPartiesSchema.safeParse({ parties: Array(20).fill(party) })
        .success,
    ).toBe(true)
    expect(
      deviationPartiesSchema.safeParse({ parties: Array(21).fill(party) })
        .success,
    ).toBe(false)
  })

  it('takes an assessment with a finding and the immediate action flag, and a conclusion with an outcome', () => {
    expect(
      deviationAssessmentSchema.safeParse({
        text: 'Rutinen ble ikke fulgt',
        finding: 'guidance_need',
        immediateAction: false,
      }).success,
    ).toBe(true)
    expect(
      deviationAssessmentSchema.safeParse({
        text: 'Rutinen ble ikke fulgt',
        finding: 'guidance_need',
      }).success,
    ).toBe(false)
    expect(
      deviationConclusionSchema.safeParse({
        text: 'Bekreftet etter samtale',
        outcome: 'partly_confirmed',
      }).success,
    ).toBe(true)
    expect(
      deviationConclusionSchema.safeParse({ text: 'x', outcome: 'maybe' })
        .success,
    ).toBe(false)
  })
})

describe('the deviation closing rules (AC-11)', () => {
  it('needs a conclusion to close from handling and a reason to close from reported', () => {
    expect(deviation.sectionRequired).toEqual([
      { from: 'handling', to: 'closed', section: 'conclusion' },
    ])
    expect(deviation.reasonRequired).toEqual([
      { from: 'reported', to: 'closed' },
    ])
  })
})

describe('suggestsHigherSeverity (AC-9)', () => {
  it('hints when immediate action meets no severity or one below high', () => {
    const urgent = { immediateAction: true }
    expect(suggestsHigherSeverity(urgent, undefined)).toBe(true)
    expect(suggestsHigherSeverity(urgent, 'low')).toBe(true)
    expect(suggestsHigherSeverity(urgent, 'medium')).toBe(true)
    expect(suggestsHigherSeverity(urgent, 'high')).toBe(false)
    expect(suggestsHigherSeverity(urgent, 'critical')).toBe(false)
  })

  it('never hints without immediate action or an assessment', () => {
    expect(suggestsHigherSeverity({ immediateAction: false }, 'low')).toBe(
      false,
    )
    expect(suggestsHigherSeverity(undefined, undefined)).toBe(false)
  })
})
