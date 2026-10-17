import { describe, expect, it } from 'vitest'
import {
  assessmentForm,
  caseFieldsChange,
  caseFieldsDiff,
  caseFieldsForm,
  caseFieldsFormFor,
  conclusionForm,
  descriptionForm,
  descriptionFormFor,
  dueNeedsReason,
  factEntryForm,
  moveCaseForm,
  moveCaseFormFor,
  newFollowUpForm,
  newFollowUpFormFor,
  partiesContent,
  partiesForm,
  reportDeviationForm,
  reportDeviationFormFor,
  statementEntryForm,
} from '../../src/cases/forms.ts'

const id = '0199a1b2-0000-7000-8000-000000000001'

describe('reportDeviationForm (spec 0007, AC-1, AC-2)', () => {
  it('takes a title and text, with severity and class optional', () => {
    const parsed = reportDeviationForm.parse({
      id,
      category: 'near_miss',
      title: ' Glemte speilkontroll ',
      text: 'Elev E-4821',
      severity: '',
      classCode: '',
    })
    expect(parsed).toEqual({
      id,
      category: 'near_miss',
      title: 'Glemte speilkontroll',
      text: 'Elev E-4821',
      severity: undefined,
      classCode: undefined,
      occurredOn: undefined,
      foundBy: undefined,
      vehicle: undefined,
      suggestedAffectedMemberId: undefined,
    })
    expect(
      reportDeviationForm.parse({
        id,
        category: 'other',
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

  it('requires the reason only on a move that needs one, and keeps the note optional (spec 0018, AC-11)', () => {
    const withReason = moveCaseFormFor(true)
    expect(withReason.safeParse({ note: '', reason: '   ' }).success).toBe(
      false,
    )
    expect(withReason.parse({ note: '', reason: ' Meldt to ganger ' })).toEqual(
      { note: undefined, reason: 'Meldt to ganger' },
    )
    expect(withReason.safeParse({ reason: 'x'.repeat(1001) }).success).toBe(
      false,
    )
    expect(moveCaseFormFor(false).parse({ note: '', reason: '' })).toEqual({
      note: undefined,
      reason: undefined,
    })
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

describe('the report form’s deviation fields (spec 0018, AC-3)', () => {
  const report = { id, category: 'vehicle_incident', title: 'T', text: 'X' }

  it('asks for the category, and words an empty or missing one as required', () => {
    for (const category of ['', undefined]) {
      const result = reportDeviationForm.safeParse({ ...report, category })
      expect(result.success).toBe(false)
      expect(
        result.error?.issues.map((i) => [i.path[0], i.message]),
      ).toContainEqual(['category', 'required'])
    }
    const unknown = reportDeviationForm.safeParse({
      ...report,
      category: 'speeding',
    })
    expect(unknown.error?.issues[0]?.message).not.toBe('required')
  })

  it('takes the date, how it was found, a vehicle and a suggested teacher, blank as none', () => {
    expect(
      reportDeviationForm.parse({
        ...report,
        occurredOn: '2026-10-03',
        foundBy: 'hospitering',
        vehicle: ' EL 12345 ',
        suggestedAffectedMemberId: id,
      }),
    ).toMatchObject({
      occurredOn: '2026-10-03',
      foundBy: 'hospitering',
      vehicle: 'EL 12345',
      suggestedAffectedMemberId: id,
    })
    expect(
      reportDeviationForm.parse({
        ...report,
        occurredOn: '',
        foundBy: '',
        vehicle: '  ',
        suggestedAffectedMemberId: '',
      }),
    ).toMatchObject({
      occurredOn: undefined,
      foundBy: undefined,
      vehicle: undefined,
      suggestedAffectedMemberId: undefined,
    })
  })

  it('refuses a vehicle over 40 characters and an unknown way of finding it', () => {
    const result = reportDeviationForm.safeParse({
      ...report,
      vehicle: 'x'.repeat(41),
      foundBy: 'rumour',
    })
    expect(result.error?.issues.map((i) => i.path[0])).toEqual([
      'foundBy',
      'vehicle',
    ])
  })

  it('refuses a date after today in the browser, and takes today', () => {
    const form = reportDeviationFormFor('2026-10-03')
    const future = form.safeParse({ ...report, occurredOn: '2026-10-04' })
    expect(future.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ['occurredOn', 'date_in_future'],
    ])
    expect(
      form.safeParse({ ...report, occurredOn: '2026-10-03' }).success,
    ).toBe(true)
    expect(form.safeParse({ ...report, occurredOn: '' }).success).toBe(true)
  })

  it('shows a date after today together with the other fields’ errors', () => {
    const result = reportDeviationFormFor('2026-10-03').safeParse({
      ...report,
      title: '',
      occurredOn: '2026-10-04',
    })
    expect(result.error?.issues.map((i) => [i.path[0], i.message])).toEqual(
      expect.arrayContaining([
        ['title', expect.any(String)],
        ['occurredOn', 'date_in_future'],
      ]),
    )
  })
})

describe('descriptionForm (spec 0018, AC-4)', () => {
  it('edits the text and the details with the report’s rules', () => {
    expect(
      descriptionForm.parse({
        text: ' Hva skjedde ',
        occurredOn: '',
        foundBy: 'own_observation',
        vehicle: '',
        suggestedAffectedMemberId: '',
      }),
    ).toEqual({
      text: 'Hva skjedde',
      occurredOn: undefined,
      foundBy: 'own_observation',
      vehicle: undefined,
      suggestedAffectedMemberId: undefined,
    })
    expect(
      descriptionFormFor('2026-10-03').safeParse({
        text: 'X',
        occurredOn: '2026-12-24',
      }).success,
    ).toBe(false)
  })
})

describe('the category on "Ansvar og frist" (spec 0018, AC-1)', () => {
  const base = { ownerMemberId: id, category: 'near_miss' }

  it('sends a changed category, and null to clear it', () => {
    expect(
      caseFieldsDiff(base, {
        ...base,
        category: 'equipment',
        reason: undefined,
      }),
    ).toEqual({ category: 'equipment' })
    expect(
      caseFieldsDiff(base, { ...base, category: undefined, reason: undefined }),
    ).toEqual({ category: null })
    expect(caseFieldsDiff(base, { ...base, reason: undefined })).toEqual({})
  })

  it('takes a category key or null on the server', () => {
    expect(caseFieldsChange.parse({ category: null })).toEqual({
      category: null,
    })
    expect(caseFieldsChange.safeParse({ category: '' }).success).toBe(false)
  })
})

describe('the entry forms (spec 0018, AC-7)', () => {
  const id = '0199a1b2-0000-7000-8000-000000000009'

  it('takes a fact with its share choice, and a statement only with who gave it', () => {
    expect(
      factEntryForm.parse({ id, text: ' Kom for sent ', share: true }),
    ).toEqual({ id, text: 'Kom for sent', share: true })
    const missing = statementEntryForm.safeParse({
      id,
      text: 'Sa nei',
      givenBy: '',
      share: false,
    })
    expect(missing.success).toBe(false)
    expect(missing.error?.issues[0]).toMatchObject({
      path: ['givenBy'],
      message: 'required',
    })
    expect(
      statementEntryForm.parse({
        id,
        text: 'Sa nei',
        givenBy: 'affected_teacher',
        share: false,
      }).givenBy,
    ).toBe('affected_teacher')
  })
})

describe('partiesForm (spec 0018, AC-8)', () => {
  const member = '0199a1b2-0000-7000-8000-00000000000b'

  it('keeps the member or the label the role uses, and drops the other', () => {
    const value = partiesForm.parse({
      parties: [
        { role: 'other_teacher', memberId: member, label: 'ignored' },
        { role: 'student', memberId: member, label: ' E-4821 ' },
      ],
    })
    expect(partiesContent(value)).toEqual({
      parties: [
        { role: 'other_teacher', memberId: member },
        { role: 'student', label: 'E-4821' },
      ],
    })
  })

  it('asks for the member or the label the role needs, and the role itself', () => {
    const result = partiesForm.safeParse({
      parties: [
        { role: 'office', memberId: '', label: '' },
        { role: 'other', memberId: '', label: ' ' },
        { role: '', memberId: '', label: '' },
      ],
    })
    expect(result.success).toBe(false)
    expect(
      result.error?.issues.map((i) => [i.path.join('.'), i.message]),
    ).toEqual([
      ['parties.0.memberId', 'required'],
      ['parties.1.label', 'required'],
      ['parties.2.role', 'required'],
    ])
  })

  it('takes at most 20 rows', () => {
    const row = { role: 'student', memberId: '', label: 'E-1' }
    expect(
      partiesForm.safeParse({ parties: Array(21).fill(row) }).success,
    ).toBe(false)
  })
})

describe('assessmentForm and conclusionForm (spec 0018, AC-9, AC-10)', () => {
  it('needs the text and a finding or an outcome', () => {
    expect(
      assessmentForm.parse({
        text: 'Vurdert',
        finding: 'complaint',
        immediateAction: true,
      }),
    ).toEqual({ text: 'Vurdert', finding: 'complaint', immediateAction: true })
    expect(
      assessmentForm.safeParse({
        text: 'Vurdert',
        finding: '',
        immediateAction: false,
      }).error?.issues[0]?.message,
    ).toBe('required')
    expect(
      conclusionForm.safeParse({ text: '', outcome: 'confirmed' }).success,
    ).toBe(false)
    expect(
      conclusionForm.parse({ text: 'Ferdig', outcome: 'reclassified' }),
    ).toEqual({ text: 'Ferdig', outcome: 'reclassified' })
  })
})

describe('newFollowUpForm (spec 0019, AC-2)', () => {
  const owner = '0199a1b2-0000-7000-8000-00000000000b'
  const value = {
    id,
    title: 'Veiledning i speilrutiner',
    ownerMemberId: owner,
    dueOn: '2026-10-20',
  }

  it('takes a title, an owner and a deadline, and no details', () => {
    expect(newFollowUpForm.parse(value)).toEqual({
      ...value,
      affectedMemberIds: [],
    })
  })

  it('requires the owner and the deadline', () => {
    const missing = newFollowUpForm.safeParse({
      ...value,
      ownerMemberId: '',
      dueOn: '',
    })
    expect(missing.success).toBe(false)
    expect(
      missing.error?.issues.map((i) => [i.path.join('.'), i.message]),
    ).toEqual([
      ['ownerMemberId', 'required'],
      ['dueOn', 'required'],
    ])
  })

  it('refuses a deadline before today in the browser, and takes today', () => {
    const form = newFollowUpFormFor('2026-10-03')
    const past = form.safeParse({ ...value, dueOn: '2026-10-02' })
    expect(past.error?.issues[0]?.message).toBe('due_in_past')
    expect(form.safeParse({ ...value, dueOn: '2026-10-03' }).success).toBe(true)
  })
})
