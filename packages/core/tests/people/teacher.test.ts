import { describe, expect, it } from 'vitest'
import {
  addCompetenceForm,
  type CardActor,
  type CardMember,
  canSaveCompetence,
  canSaveOwnContact,
  canSetHealthDate,
  competenceChanged,
  competenceKinds,
  editableSections,
  employmentChange,
  firstAidMissing,
  healthWarning,
  isCurrentCompetence,
  noProfile,
  profileChanges,
  shownEmploymentStatus,
  sortCompetences,
  type TeacherProfile,
  teacherContactForm,
  teacherEmploymentForm,
  teacherHealthForm,
  teacherListSearch,
} from '../../src/people/teacher.ts'

const today = '2026-10-14'
const memberId = '01900000-0000-7000-8000-000000000001'
const leader: CardActor = { memberId: 'leader', role: 'faglig_leder' }
const teacherActor: CardActor = { memberId: 't1', role: 'teacher' }
const teacher: CardMember = { id: 't1', role: 'teacher', status: 'active' }
const issues = (result: {
  readonly success: boolean
  readonly error?: { readonly issues: readonly { readonly message: string }[] }
}) => (result.error?.issues ?? []).map((i) => i.message)

describe('healthWarning (AC-7)', () => {
  it('says expired before today, nothing on today itself past the window', () => {
    expect(healthWarning('2026-10-13', today)).toBe('expired')
    expect(healthWarning(today, today)).toBe('expiring')
    expect(healthWarning(undefined, today)).toBeUndefined()
  })

  it('says expiring up to and including today plus 6 months', () => {
    expect(healthWarning('2027-04-14', today)).toBe('expiring')
    expect(healthWarning('2027-04-15', today)).toBeUndefined()
  })

  it('clamps a month end, so 31 August reaches 28 or 29 February', () => {
    expect(healthWarning('2027-02-28', '2026-08-31')).toBe('expiring')
    expect(healthWarning('2027-03-01', '2026-08-31')).toBeUndefined()
    expect(healthWarning('2028-02-29', '2027-08-31')).toBe('expiring')
  })
})

describe('competences (AC-10, AC-11)', () => {
  const aid = (validFrom: string, validTo?: string) =>
    ({ kind: 'first_aid_instructor', validFrom, validTo }) as const

  it('is current from its start through its end day, open ended or not', () => {
    expect(isCurrentCompetence(aid(today), today)).toBe(true)
    expect(isCurrentCompetence(aid('2020-01-01', today), today)).toBe(true)
    expect(isCurrentCompetence(aid('2020-01-01', '2026-10-13'), today)).toBe(
      false,
    )
    expect(isCurrentCompetence(aid('2026-10-15'), today)).toBe(false)
  })

  it('misses first aid only when it is taught without a current approval', () => {
    expect(firstAidMissing(false, [], today)).toBe(false)
    expect(firstAidMissing(true, [], today)).toBe(true)
    expect(
      firstAidMissing(true, [aid('2020-01-01', '2025-01-01')], today),
    ).toBe(true)
    expect(firstAidMissing(true, [aid('2026-11-01')], today)).toBe(true)
    expect(
      firstAidMissing(
        true,
        [{ kind: 'other', validFrom: '2020-01-01', validTo: undefined }],
        today,
      ),
    ).toBe(true)
    expect(firstAidMissing(true, [aid('2020-01-01')], today)).toBe(false)
  })

  it('sorts current ones by type then latest start, and keeps expired apart', () => {
    const rows = [
      { kind: 'other', validFrom: '2024-01-01', validTo: undefined },
      { kind: 'teacher_training', validFrom: '2010-01-01', validTo: undefined },
      { kind: 'other', validFrom: '2025-01-01', validTo: undefined },
      {
        kind: 'teacher_training',
        validFrom: '2020-01-01',
        validTo: '2021-01-01',
      },
    ] as const
    const { current, expired } = sortCompetences(rows, today)
    expect(current).toEqual([rows[1], rows[2], rows[0]])
    expect(expired).toEqual([rows[3]])
  })

  it('has the nine kinds in the spec order', () => {
    expect(competenceKinds).toHaveLength(9)
    expect(competenceKinds[0]).toBe('teacher_training')
    expect(competenceKinds.at(-1)).toBe('other')
  })

  it('refuses a start in the future and dates out of bounds (AC-17)', () => {
    expect(
      canSaveCompetence({ validFrom: today, validTo: undefined }, today).ok,
    ).toBe(true)
    expect(
      canSaveCompetence({ validFrom: '2026-10-15', validTo: undefined }, today),
    ).toEqual({ ok: false, error: 'in_future' })
    expect(
      canSaveCompetence({ validFrom: today, validTo: '2046-10-15' }, today),
    ).toEqual({ ok: false, error: 'invalid_date' })
    expect(
      canSaveCompetence({ validFrom: today, validTo: '2046-10-14' }, today).ok,
    ).toBe(true)
  })

  it('validates the dialog: trimmed texts, the end not before the start', () => {
    const parsed = addCompetenceForm.safeParse({
      memberId,
      kind: 'other',
      description: '  Kurs  ',
      issuer: '',
      validFrom: '2026-01-01',
      validTo: '2025-12-31',
      note: '   ',
    })
    expect(issues(parsed)).toEqual(['end_before_start'])
    const ok = addCompetenceForm.parse({
      memberId,
      kind: 'other',
      description: '  Kurs  ',
      issuer: '',
      validFrom: '2026-01-01',
      validTo: '',
      note: '   ',
    })
    expect(ok).toEqual({
      memberId,
      kind: 'other',
      description: 'Kurs',
      issuer: undefined,
      validFrom: '2026-01-01',
      validTo: undefined,
      note: undefined,
    })
    expect(
      addCompetenceForm.safeParse({
        memberId,
        kind: 'other',
        validFrom: '1949-12-31',
      }).success,
    ).toBe(false)
    expect(
      addCompetenceForm.safeParse({
        memberId,
        kind: 'other',
        validFrom: '2026-02-30',
      }).success,
    ).toBe(false)
  })

  it('notices any changed field and only those', () => {
    const row = {
      kind: 'other',
      validFrom: '2026-01-01',
      validTo: undefined,
      description: 'A',
      issuer: undefined,
      note: undefined,
    } as const
    expect(competenceChanged(row, { ...row })).toBe(false)
    expect(competenceChanged(row, { ...row, note: 'x' })).toBe(true)
  })
})

describe('the section forms (AC-6, AC-8, AC-13)', () => {
  it('normalises the mobile and clears it when empty', () => {
    expect(
      teacherContactForm.parse({ memberId, mobile: '+47 912 34 567' }),
    ).toEqual({
      memberId,
      mobile: '+4791234567',
    })
    expect(
      teacherContactForm.parse({ memberId, mobile: '', version: 2 }).mobile,
    ).toBeUndefined()
    expect(
      teacherContactForm.safeParse({ memberId, mobile: '1234' }).success,
    ).toBe(false)
  })

  it('needs an end date for Sluttet, after the start', () => {
    expect(
      issues(
        teacherEmploymentForm.safeParse({
          memberId,
          status: 'left',
          employedFrom: '2020-01-01',
        }),
      ),
    ).toEqual(['end_required'])
    expect(
      issues(
        teacherEmploymentForm.safeParse({
          memberId,
          status: 'active',
          employedFrom: '2020-01-01',
          employedTo: '2019-12-31',
        }),
      ),
    ).toEqual(['end_before_start'])
  })

  it('removes the health date when none is sent', () => {
    expect(teacherHealthForm.parse({ memberId, version: 1 })).toEqual({
      memberId,
      version: 1,
    })
  })

  it('falls back to the defaults for odd search params (AC-3)', () => {
    expect(
      teacherListSearch.parse({ q: '  ola ', status: 'nope', page: 0 }),
    ).toEqual({
      q: 'ola',
      status: undefined,
      page: undefined,
    })
  })
})

describe('editableSections (AC-4 to AC-11)', () => {
  it('lets the leader edit every section of a live card', () => {
    expect(
      Object.values(editableSections(leader, teacher, noProfile, false)),
    ).toEqual([true, true, true, true, true])
  })

  it('edits nothing in a closed school or on a deactivated member', () => {
    const closed = editableSections(leader, teacher, noProfile, true)
    const gone = editableSections(
      leader,
      { ...teacher, status: 'deactivated' },
      noProfile,
      false,
    )
    for (const e of [closed, gone])
      expect(Object.values(e).some(Boolean)).toBe(false)
  })

  it('lets the own teacher edit Kontakt only while the switch is on', () => {
    const on = { ...noProfile, canEditContact: true }
    expect(
      editableSections(teacherActor, teacher, noProfile, false).contact,
    ).toBe(false)
    expect(editableSections(teacherActor, teacher, on, false)).toEqual({
      contact: true,
      employment: false,
      health: false,
      teaching: false,
      competences: false,
    })
    expect(
      editableSections({ memberId: 'x', role: 'teacher' }, teacher, on, false)
        .contact,
    ).toBe(false)
  })

  it('refuses a self save with the switch off, or one that sends the switch', () => {
    const on = { ...noProfile, canEditContact: true }
    expect(canSaveOwnContact(on, {}).ok).toBe(true)
    expect(canSaveOwnContact(noProfile, {})).toEqual({
      ok: false,
      error: 'not_allowed',
    })
    expect(canSaveOwnContact(on, { canEditContact: true })).toEqual({
      ok: false,
      error: 'not_allowed',
    })
  })
})

describe('employmentChange (AC-8, AC-9)', () => {
  const left = {
    status: 'left',
    employedFrom: '2020-01-01',
    employedTo: today,
  } as const

  it('leaves a teacher with an end date', () => {
    const result = employmentChange(leader, teacher, noProfile, left, today)
    expect(result).toEqual({
      ok: true,
      value: {
        profile: {
          ...noProfile,
          employmentStatus: 'left',
          employedFrom: '2020-01-01',
          employedTo: today,
        },
        leaving: true,
      },
    })
  })

  it('refuses leaving the faglig leder or yourself, and needs the end date', () => {
    const fl: CardMember = {
      id: 'leader',
      role: 'faglig_leder',
      status: 'active',
    }
    expect(employmentChange(leader, fl, noProfile, left, today)).toEqual({
      ok: false,
      error: 'not_allowed',
    })
    const deputy: CardActor = { memberId: 't1', role: 'faglig_leder' }
    expect(employmentChange(deputy, teacher, noProfile, left, today)).toEqual({
      ok: false,
      error: 'not_allowed',
    })
    expect(
      employmentChange(
        leader,
        teacher,
        noProfile,
        { status: 'left', employedFrom: undefined, employedTo: undefined },
        today,
      ),
    ).toEqual({ ok: false, error: 'end_required' })
  })

  it('lets the leader edit their own employment except to Sluttet', () => {
    const fl: CardMember = {
      id: 'leader',
      role: 'faglig_leder',
      status: 'active',
    }
    const result = employmentChange(
      leader,
      fl,
      noProfile,
      {
        status: 'substitute',
        employedFrom: '2020-01-01',
        employedTo: undefined,
      },
      today,
    )
    expect(result.ok && result.value.leaving).toBe(false)
  })

  it('refuses any change on a deactivated member', () => {
    expect(
      employmentChange(
        leader,
        { ...teacher, status: 'deactivated' },
        noProfile,
        { status: 'active', employedFrom: undefined, employedTo: undefined },
        today,
      ),
    ).toEqual({ ok: false, error: 'member_deactivated' })
  })

  it('clears the end date when moving out of Sluttet', () => {
    const before: TeacherProfile = {
      ...noProfile,
      employmentStatus: 'left',
      employedTo: '2026-01-01',
    }
    const result = employmentChange(
      leader,
      teacher,
      before,
      { status: 'active', employedFrom: undefined, employedTo: '2026-01-01' },
      today,
    )
    expect(result.ok && result.value.profile.employedTo).toBeUndefined()
  })

  it('refuses dates out of bounds and an end before the start', () => {
    expect(
      employmentChange(
        leader,
        teacher,
        noProfile,
        { status: 'active', employedFrom: '2047-01-01', employedTo: undefined },
        today,
      ),
    ).toEqual({ ok: false, error: 'invalid_date' })
    expect(
      employmentChange(
        leader,
        teacher,
        noProfile,
        {
          status: 'active',
          employedFrom: '2020-01-02',
          employedTo: '2020-01-01',
        },
        today,
      ),
    ).toEqual({ ok: false, error: 'end_before_start' })
  })

  it('bounds the health date too (AC-17)', () => {
    expect(canSetHealthDate('2031-10-14', today).ok).toBe(true)
    expect(canSetHealthDate('2046-10-15', today)).toEqual({
      ok: false,
      error: 'invalid_date',
    })
  })
})

describe('profileChanges (AC-12)', () => {
  it('records nothing for an equal save, and one kind per changed group', () => {
    expect(profileChanges(noProfile, { ...noProfile })).toEqual([])
    expect(
      profileChanges(noProfile, {
        ...noProfile,
        mobile: '91234567',
        canEditContact: true,
        employmentStatus: 'substitute',
        employedFrom: '2020-01-01',
        teachesTgk: true,
        teachesTim: true,
      }),
    ).toEqual([
      'contact_changed',
      'contact_permission_changed',
      'employment_changed',
      'teaching_changed',
    ])
  })
})

describe('shownEmploymentStatus (AC-2)', () => {
  it('shows a deactivated member as left whatever the profile says', () => {
    expect(shownEmploymentStatus({ status: 'deactivated' }, noProfile)).toBe(
      'left',
    )
    expect(
      shownEmploymentStatus(
        { status: 'invited' },
        { employmentStatus: 'substitute' },
      ),
    ).toBe('substitute')
  })
})
