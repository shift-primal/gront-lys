import { describe, expect, it } from 'vitest'
import {
  addAuthorisationsFieldsOn,
  addAuthorisationsForm,
  authorisableClassCodes,
  authorisableClasses,
  authorisationState,
  canConfirm,
  canEnd,
  canRecordCheck,
  canRemove,
  classesCell,
  confirmAuthorisationFieldsOn,
  confirmAuthorisationForm,
  endAuthorisationFieldsOn,
  endAuthorisationForm,
  isActiveAuthorisation,
  latestCheck,
  periodEndHint,
  sortAuthorisations,
  specialEducationFieldsOn,
  specialEducationForm,
  toAddAuthorisations,
  toConfirmAuthorisation,
} from '../../src/people/authorisation.ts'

const today = '2026-10-16'
const memberId = '01900000-0000-7000-8000-000000000001'
const id = '01900000-0000-7000-8000-000000000002'
const issues = (result: {
  readonly success: boolean
  readonly error?: {
    readonly issues: readonly {
      readonly message: string
      readonly path: readonly PropertyKey[]
    }[]
  }
}) =>
  (result.error?.issues ?? []).map(
    (i) => `${i.path.map(String).join('.')}:${i.message}`,
  )

const check = (
  idValue: string,
  confirmedAt: string,
  validUntil: string,
  checkedOn = '2026-01-01',
) => ({
  id: idValue,
  confirmedAt: new Date(confirmedAt),
  checkedOn,
  validUntil,
})

describe('authorisationState (AC-6)', () => {
  it('is ended once an end date is set, whatever the checks say', () => {
    expect(
      authorisationState(
        { endedOn: '2026-01-01' },
        [check('a', '2026-01-01T10:00:00Z', '2030-12-31')],
        today,
      ),
    ).toBe('ended')
  })

  it('waits with no check', () => {
    expect(authorisationState({ endedOn: undefined }, [], today)).toBe(
      'waiting',
    )
  })

  it('reads the latest check: expired before today, expiring through today plus 90 days', () => {
    const at = (validUntil: string) =>
      authorisationState(
        { endedOn: undefined },
        [check('a', '2026-01-01T10:00:00Z', validUntil)],
        today,
      )
    expect(at('2026-10-15')).toBe('expired')
    expect(at(today)).toBe('expiring')
    expect(at('2027-01-14')).toBe('expiring')
    expect(at('2027-01-15')).toBe('valid')
  })

  it('takes the latest confirmation, not the latest date, from checks out of order', () => {
    const checks = [
      check('b', '2026-05-01T10:00:00Z', '2026-10-01'),
      check('a', '2026-03-01T10:00:00Z', '2030-12-31'),
    ]
    expect(authorisationState({ endedOn: undefined }, checks, today)).toBe(
      'expired',
    )
  })

  it('breaks a tie in the same instant by the higher id', () => {
    const at = '2026-05-01T10:00:00Z'
    const checks = [check('b', at, '2030-12-31'), check('a', at, '2026-01-01')]
    expect(latestCheck(checks)?.id).toBe('b')
    expect(latestCheck([...checks].reverse())?.id).toBe('b')
    expect(latestCheck([])).toBeUndefined()
  })
})

describe('isActiveAuthorisation (AC-6)', () => {
  const active = { status: 'active' } as const
  const working = { employmentStatus: 'active' } as const

  it('counts valid and expiring only', () => {
    expect(isActiveAuthorisation('valid', active, working)).toBe(true)
    expect(isActiveAuthorisation('expiring', active, working)).toBe(true)
    for (const state of ['waiting', 'expired', 'ended'] as const) {
      expect(isActiveAuthorisation(state, active, working)).toBe(false)
    }
  })

  it('stops counting for a deactivated or left member', () => {
    expect(
      isActiveAuthorisation('valid', { status: 'deactivated' }, working),
    ).toBe(false)
    expect(
      isActiveAuthorisation('valid', active, { employmentStatus: 'left' }),
    ).toBe(false)
    expect(
      isActiveAuthorisation(
        'valid',
        { status: 'invited' },
        {
          employmentStatus: 'substitute',
        },
      ),
    ).toBe(true)
  })
})

describe('sortAuthorisations (AC-2)', () => {
  const row = (state: string, sortOrder: number, endedOn?: string) =>
    ({ state, sortOrder, endedOn }) as {
      state: 'ended' | 'waiting' | 'expired' | 'expiring' | 'valid'
      sortOrder: number
      endedOn: string | undefined
    }

  it('lists waiting, expired, expiring and valid, each by class order, then history newest first', () => {
    const rows = [
      row('valid', 6),
      row('ended', 3, '2025-01-01'),
      row('waiting', 9),
      row('expired', 4),
      row('valid', 1),
      row('ended', 5, '2026-01-01'),
      row('expiring', 2),
    ]
    const sorted = sortAuthorisations(rows, (r) => r.endedOn)
    expect(sorted.current.map((r) => [r.state, r.sortOrder])).toEqual([
      ['waiting', 9],
      ['expired', 4],
      ['expiring', 2],
      ['valid', 1],
      ['valid', 6],
    ])
    expect(sorted.history.map((r) => r.endedOn)).toEqual([
      '2026-01-01',
      '2025-01-01',
    ])
  })
})

describe('the classes (AC-3)', () => {
  it('never offers B78 on its own', () => {
    expect(authorisableClassCodes).not.toContain('B78')
    expect(authorisableClassCodes).toHaveLength(18)
    expect(
      authorisableClasses([{ code: 'B' }, { code: 'B78' }]).map((c) => c.code),
    ).toEqual(['B'])
  })
})

describe('confirmAuthorisationForm, the server input (AC-4)', () => {
  const base = {
    id,
    version: 1,
    shown: 'svv',
    checkedOn: '2026-10-01',
    validUntil: '2028-12-31',
    attested: true,
  } as const

  it('takes a check with the row and its version', () => {
    expect(confirmAuthorisationForm.safeParse(base).success).toBe(true)
    expect(
      confirmAuthorisationForm.safeParse({ ...base, version: undefined })
        .success,
    ).toBe(false)
  })

  it('needs a trimmed description for "Annen dokumentasjon", at most 200 characters', () => {
    expect(
      issues(
        confirmAuthorisationForm.safeParse({
          ...base,
          shown: 'other',
          shownNote: '   ',
        }),
      ),
    ).toEqual(['shownNote:note_required'])
    expect(
      confirmAuthorisationForm.parse({
        ...base,
        shown: 'other',
        shownNote: ' Attest fra Sverige ',
      }).shownNote,
    ).toBe('Attest fra Sverige')
    expect(
      confirmAuthorisationForm.safeParse({
        ...base,
        shown: 'other',
        shownNote: 'x'.repeat(201),
      }).success,
    ).toBe(false)
  })

  it('needs the box ticked and an approval that holds on the check day', () => {
    expect(
      issues(
        confirmAuthorisationForm.safeParse({
          ...base,
          attested: false,
          validUntil: '2026-09-30',
        }),
      ),
    ).toEqual(['attested:attest_required', 'validUntil:before_check_date'])
  })

  it('rejects a day that does not exist or comes before 1950', () => {
    expect(
      confirmAuthorisationForm.safeParse({ ...base, checkedOn: '2026-02-31' })
        .success,
    ).toBe(false)
    expect(
      confirmAuthorisationForm.safeParse({ ...base, checkedOn: '1949-12-31' })
        .success,
    ).toBe(false)
  })
})

describe('the confirm dialog (AC-4, AC-17)', () => {
  const fields = confirmAuthorisationFieldsOn(today)
  const empty = {
    shown: '',
    shownNote: '',
    checkedOn: '',
    validUntil: '',
    attested: false,
  }

  it('words every missing field', () => {
    expect(issues(fields.safeParse(empty))).toEqual([
      'shown:required',
      'checkedOn:required',
      'validUntil:required',
      'attested:attest_required',
    ])
  })

  it('refuses a check day after today and a date past today plus 20 years', () => {
    expect(
      issues(
        fields.safeParse({
          ...empty,
          shown: 'svv',
          checkedOn: '2026-10-17',
          validUntil: '2046-10-17',
          attested: true,
        }),
      ),
    ).toEqual(['checkedOn:in_future', 'validUntil:invalid_date'])
  })

  it('turns into the server input', () => {
    const value = {
      shown: 'svv',
      shownNote: '',
      checkedOn: today,
      validUntil: '2046-10-16',
      attested: true,
    }
    expect(fields.safeParse(value).success).toBe(true)
    expect(
      confirmAuthorisationForm.safeParse(
        toConfirmAuthorisation({ id, version: 3 }, value),
      ).success,
    ).toBe(true)
  })
})

describe('addAuthorisationsForm (AC-3)', () => {
  const checkPart = {
    shown: 'teacher_document',
    checkedOn: '2026-10-01',
    attested: true,
  } as const

  it('takes classes to check later with no dates', () => {
    expect(
      addAuthorisationsForm.safeParse({
        memberId,
        classes: [{ code: 'A1' }, { code: 'A2' }],
      }).success,
    ).toBe(true)
  })

  it('needs at least one class, each once, and never B78', () => {
    expect(
      issues(addAuthorisationsForm.safeParse({ memberId, classes: [] })),
    ).toEqual(['classes:classes_required'])
    expect(
      issues(
        addAuthorisationsForm.safeParse({
          memberId,
          classes: [{ code: 'B' }, { code: 'B' }],
        }),
      ),
    ).toEqual(['classes:duplicate_class'])
    expect(
      addAuthorisationsForm.safeParse({ memberId, classes: [{ code: 'B78' }] })
        .success,
    ).toBe(false)
  })

  it('needs a "Gyldig til" per class when checked now, each on or after the check day', () => {
    expect(
      issues(
        addAuthorisationsForm.safeParse({
          memberId,
          classes: [
            { code: 'B', validUntil: '2028-12-31' },
            { code: 'C' },
            { code: 'BE', validUntil: '2026-09-30' },
          ],
          check: checkPart,
        }),
      ),
    ).toEqual([
      'classes.1.validUntil:required',
      'classes.2.validUntil:before_check_date',
    ])
  })

  it('keeps each class its own date', () => {
    const parsed = addAuthorisationsForm.parse({
      memberId,
      classes: [
        { code: 'B', validUntil: '2028-12-31' },
        { code: 'C', validUntil: '2030-12-31' },
      ],
      check: checkPart,
    })
    expect(parsed.classes.map((c) => c.validUntil)).toEqual([
      '2028-12-31',
      '2030-12-31',
    ])
  })
})

describe('the add dialog (AC-3)', () => {
  const addAuthorisationsFields = addAuthorisationsFieldsOn(today)
  const later = {
    classes: ['B'],
    when: 'later',
    shown: '',
    shownNote: '',
    checkedOn: '',
    validUntil: {},
    attested: false,
    specialEducationOn: '',
  } as const

  it('asks nothing more when checking later', () => {
    expect(addAuthorisationsFields.safeParse(later).success).toBe(true)
    expect(
      issues(addAuthorisationsFields.safeParse({ ...later, classes: [] })),
    ).toEqual(['classes:classes_required'])
  })

  it('asks for every check field and a date per ticked class when checking now', () => {
    expect(
      issues(
        addAuthorisationsFields.safeParse({
          ...later,
          classes: ['B', 'C'],
          when: 'now',
          validUntil: { B: '2028-12-31', D: '' },
        }),
      ),
    ).toEqual([
      'shown:required',
      'checkedOn:required',
      'validUntil.C:required',
      'attested:attest_required',
    ])
  })

  it('turns into the server input with only the ticked classes', () => {
    const fields = {
      ...later,
      classes: ['B'],
      when: 'now',
      shown: 'svv',
      checkedOn: '2026-10-01',
      validUntil: { B: '2028-12-31', C: '2030-12-31' },
      attested: true,
    } as const
    expect(addAuthorisationsFields.safeParse(fields).success).toBe(true)
    const input = toAddAuthorisations(memberId, fields)
    expect(input.classes).toEqual([{ code: 'B', validUntil: '2028-12-31' }])
    expect(addAuthorisationsForm.safeParse(input).success).toBe(true)
    expect(toAddAuthorisations(memberId, later).check).toBeUndefined()
    expect(
      toAddAuthorisations(memberId, later).specialEducationOn,
    ).toBeUndefined()
  })

  it('takes one optional special education day, not after today (spec 0023, AC-21)', () => {
    const on = (specialEducationOn: string) =>
      issues(
        addAuthorisationsFields.safeParse({ ...later, specialEducationOn }),
      )
    expect(on('')).toEqual([])
    expect(on('2025-06-01')).toEqual([])
    expect(on('2026-10-17')).toEqual(['specialEducationOn:in_future'])
    expect(on('2026-02-30')).toEqual(['specialEducationOn:invalid_date'])
    expect(
      toAddAuthorisations(memberId, {
        ...later,
        specialEducationOn: '2025-06-01',
      }).specialEducationOn,
    ).toBe('2025-06-01')
    const dialog = specialEducationFieldsOn(today)
    expect(issues(dialog.safeParse({ specialEducationOn: '' }))).toEqual([])
    expect(
      issues(dialog.safeParse({ specialEducationOn: '2026-10-17' })),
    ).toEqual(['specialEducationOn:in_future'])
    expect(specialEducationForm.parse({ id, version: 1 })).toEqual({
      id,
      version: 1,
    })
  })
})

describe('the dates at save time (AC-4, AC-17)', () => {
  it('refuses a check day after today and a date past today plus 20 years', () => {
    expect(
      canRecordCheck(
        { checkedOn: '2026-10-17', validUntil: '2028-12-31' },
        today,
      ),
    ).toEqual({ ok: false, error: 'in_future' })
    expect(
      canRecordCheck({ checkedOn: today, validUntil: '2046-10-17' }, today),
    ).toEqual({ ok: false, error: 'invalid_date' })
    expect(
      canRecordCheck({ checkedOn: today, validUntil: '2046-10-16' }, today).ok,
    ).toBe(true)
    expect(
      canRecordCheck({ checkedOn: today, validUntil: '2026-10-15' }, today),
    ).toEqual({ ok: false, error: 'before_check_date' })
  })

  it('hints when an approval period does not end on 31 December', () => {
    expect(periodEndHint('2028-12-31')).toBe(false)
    expect(periodEndHint('2028-06-30')).toBe(true)
    expect(periodEndHint('')).toBe(false)
  })
})

describe('confirm, end and remove (AC-4, AC-5)', () => {
  it('confirms only a row that has not ended', () => {
    expect(canConfirm({ endedOn: undefined }).ok).toBe(true)
    expect(canConfirm({ endedOn: '2026-01-01' })).toEqual({
      ok: false,
      error: 'ended',
    })
  })

  it('ends on a day from the row was made and its latest check through today', () => {
    const row = {
      endedOn: undefined,
      createdDay: '2026-03-01',
      latestCheckedOn: '2026-05-01',
    }
    expect(canEnd(row, today, today).ok).toBe(true)
    expect(canEnd(row, '2026-05-01', today).ok).toBe(true)
    expect(canEnd(row, '2026-04-30', today)).toEqual({
      ok: false,
      error: 'before_check',
    })
    expect(
      canEnd({ ...row, latestCheckedOn: undefined }, '2026-02-28', today),
    ).toEqual({ ok: false, error: 'invalid_date' })
    expect(canEnd(row, '2026-10-17', today)).toEqual({
      ok: false,
      error: 'in_future',
    })
    expect(canEnd({ ...row, endedOn: '2026-06-01' }, today, today)).toEqual({
      ok: false,
      error: 'ended',
    })
  })

  it('removes only a row with no check', () => {
    expect(canRemove(0).ok).toBe(true)
    expect(canRemove(1)).toEqual({ ok: false, error: 'has_checks' })
  })
})

describe('the end dialog (AC-5)', () => {
  const fields = endAuthorisationFieldsOn(today, {
    createdDay: '2026-03-01',
    latestCheckedOn: '2026-05-01',
  })
  const issue = (endedOn: string) => issues(fields.safeParse({ endedOn }))

  it('takes a day from the latest check through today', () => {
    expect(issue('2026-05-01')).toEqual([])
    expect(issue(today)).toEqual([])
    expect(issue('2026-04-30')).toEqual(['endedOn:before_check'])
    expect(issue('2026-10-17')).toEqual(['endedOn:in_future'])
    expect(issue('')).toEqual(['endedOn:required'])
    expect(issue('2026-02-31')).toEqual(['endedOn:invalid_date'])
  })

  it('is the server input with the row and its version', () => {
    expect(
      endAuthorisationForm.safeParse({ id, version: 2, endedOn: today })
        .success,
    ).toBe(true)
  })
})

describe('classesCell (AC-12)', () => {
  const row = (
    classCode: string,
    sortOrder: number,
    checks: readonly ReturnType<typeof check>[],
    endedOn?: string,
  ) => ({ classCode, sortOrder, endedOn, checks })
  const rows = [
    row('BE', 5, [check('c1', '2026-10-01T10:00:00Z', '2028-12-31')]),
    row('B', 4, [check('c2', '2026-10-01T10:00:00Z', today)]),
    row('A2', 2, [check('c3', '2026-10-01T10:00:00Z', '2026-10-15')]),
    row('C1', 7, []),
    row('T', 9, [check('c4', '2026-10-01T10:00:00Z', '2028-12-31')], today),
  ]
  const active = { status: 'active' as const }
  const working = { employmentStatus: 'active' as const }

  it('lists active classes in class order and names the waiting ones', () => {
    expect(classesCell(rows, active, working, today)).toEqual({
      codes: ['B', 'BE'],
      waiting: ['C1'],
    })
  })

  it('lists nothing active for a leaver or a deactivated member', () => {
    expect(
      classesCell(rows, active, { employmentStatus: 'left' }, today).codes,
    ).toEqual([])
    expect(
      classesCell(rows, { status: 'deactivated' }, working, today).codes,
    ).toEqual([])
  })
})
