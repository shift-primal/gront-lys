import { describe, expect, it } from 'vitest'
import {
  createPlanFields,
  executionFieldsFor,
  fieldsFromPeriod,
  periodFromFields,
  planLineFields,
  planLineFieldsChecked,
} from '../../src/planning/forms.ts'

// Spec 0025: the plan forms, shared by the browser and the server validator.

const memberId = '00000000-0000-4000-8000-000000000002'

const line = {
  memberId,
  kind: 'both',
  classCode: '',
  topic: '  Sikkerhetskurs på bane ',
  when: 'month',
  fromMonth: '4',
  toMonth: '',
  purpose: 'new_teacher',
  comment: '   ',
  reason: '',
}

const codes = (r: { success: boolean; error?: { issues: unknown[] } }) =>
  (r.error?.issues ?? []).map((i) => {
    const issue = i as { path: PropertyKey[]; message: string }
    return `${issue.path.join('.')}:${issue.message}`
  })

describe('planLineFields (AC-3)', () => {
  it('trims text, drops blanks and reads months from a select', () => {
    expect(planLineFields.parse(line)).toEqual({
      memberId,
      kind: 'both',
      classCode: undefined,
      topic: 'Sikkerhetskurs på bane',
      when: 'month',
      fromMonth: 4,
      toMonth: undefined,
      purpose: 'new_teacher',
      comment: undefined,
      reason: undefined,
    })
  })

  it('asks for the teacher, what and why', () => {
    const parsed = planLineFields.safeParse({
      ...line,
      memberId: '',
      kind: '',
      purpose: '',
    })
    expect(codes(parsed)).toEqual([
      'memberId:required',
      'kind:required',
      'purpose:required',
    ])
  })

  it('needs "Til måned", not before "Fra måned", for a run of months', () => {
    expect(
      codes(planLineFieldsChecked.safeParse({ ...line, when: 'months' })),
    ).toEqual(['toMonth:required'])
    expect(
      codes(
        planLineFieldsChecked.safeParse({
          ...line,
          when: 'months',
          toMonth: '3',
        }),
      ),
    ).toEqual(['toMonth:period_reversed'])
    expect(
      planLineFieldsChecked.safeParse({ ...line, when: 'months', toMonth: '6' })
        .success,
    ).toBe(true)
    // The server's plain schema takes it, and core refuses the period.
    expect(planLineFields.safeParse({ ...line, when: 'months' }).success).toBe(
      true,
    )
  })

  it('turns the fields into a period and back', () => {
    for (const fields of [
      { when: 'month', fromMonth: 4, toMonth: undefined },
      { when: 'months', fromMonth: 4, toMonth: 6 },
      { when: 'first_half', fromMonth: 1, toMonth: undefined },
      { when: 'second_half', fromMonth: 7, toMonth: undefined },
    ] as const) {
      const period = periodFromFields(fields)
      expect(period && fieldsFromPeriod(period)).toEqual(fields)
    }
  })
})

describe('createPlanFields and executionFieldsFor (AC-1, AC-7)', () => {
  it('needs a lock date and keeps the method optional', () => {
    expect(
      codes(createPlanFields.safeParse({ lockOn: '', method: '' })),
    ).toEqual(['lockOn:required'])
    expect(
      createPlanFields.parse({ lockOn: '2027-01-15', method: ' ' }).method,
    ).toBe(undefined)
  })

  it('refuses a done date after today in the browser', () => {
    const fields = executionFieldsFor('2027-03-10')
    const base = {
      method: 'conversation',
      note: 'Samtale',
      coPresentMemberId: '',
    }
    expect(codes(fields.safeParse({ ...base, doneOn: '2027-03-11' }))).toEqual([
      'doneOn:date_in_future',
    ])
    expect(fields.safeParse({ ...base, doneOn: '2027-03-10' }).success).toBe(
      true,
    )
  })
})
