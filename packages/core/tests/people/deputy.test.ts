import { describe, expect, it } from 'vitest'
import {
  areaClasses,
  areasNeedingClass,
  assignDeputyAreaForm,
  deputyEligibility,
  endDeputyAreaForm,
  leaderCoversArea,
  roleAfterAreas,
} from '../../src/people/deputy.ts'

const classes = [
  { code: 'AM146', deputyArea: 'am146' },
  { code: 'A1', deputyArea: 'mc' },
  { code: 'A2', deputyArea: 'mc' },
  { code: 'A', deputyArea: 'mc' },
  { code: 'B', deputyArea: undefined },
  { code: 'T', deputyArea: 'tractor' },
] as const

const teacher = { role: 'teacher', status: 'active' } as const
const working = { employmentStatus: 'active' } as const

describe('areaClasses (AC-9)', () => {
  it('keeps the area classes the school offers today', () => {
    expect(areaClasses('mc', classes, ['A2', 'B', 'A'])).toEqual(['A2', 'A'])
    expect(areaClasses('tractor', classes, ['B'])).toEqual([])
  })
})

describe('deputyEligibility (AC-9)', () => {
  it('needs an active authorisation in every offered class of the area', () => {
    expect(
      deputyEligibility(teacher, working, ['A2', 'A'], ['A2', 'A']).ok,
    ).toBe(true)
    expect(deputyEligibility(teacher, working, ['A2'], ['A2', 'A'])).toEqual({
      ok: false,
      error: { missing: ['A'] },
    })
  })

  it('refuses an area the school does not offer', () => {
    expect(deputyEligibility(teacher, working, ['T'], [])).toEqual({
      ok: false,
      error: 'no_offered_classes',
    })
  })

  it('is only for an active teacher or deputy still at the school', () => {
    const refused = { ok: false, error: 'not_allowed' }
    expect(
      deputyEligibility({ ...teacher, role: 'office' }, working, ['A'], ['A']),
    ).toEqual(refused)
    expect(
      deputyEligibility(
        { ...teacher, role: 'faglig_leder' },
        working,
        ['A'],
        ['A'],
      ),
    ).toEqual(refused)
    for (const status of ['invited', 'no_login', 'deactivated'] as const) {
      expect(
        deputyEligibility({ ...teacher, status }, working, ['A'], ['A']),
      ).toEqual(refused)
    }
    expect(
      deputyEligibility(teacher, { employmentStatus: 'left' }, ['A'], ['A']),
    ).toEqual(refused)
    expect(
      deputyEligibility(
        { ...teacher, role: 'deputy_lead' },
        working,
        ['A'],
        ['A'],
      ).ok,
    ).toBe(true)
  })
})

describe('leaderCoversArea (AC-9)', () => {
  it('is true only when the leader holds every offered class of the area', () => {
    expect(leaderCoversArea(['A2', 'A', 'B'], ['A2', 'A'])).toBe(true)
    expect(leaderCoversArea(['A2'], ['A2', 'A'])).toBe(false)
    expect(leaderCoversArea(['A2'], [])).toBe(false)
  })
})

describe('roleAfterAreas (AC-10, AC-11)', () => {
  it('moves a teacher up on the first area and a deputy down on the last', () => {
    expect(roleAfterAreas('teacher', 1)).toBe('deputy_lead')
    expect(roleAfterAreas('deputy_lead', 0)).toBe('teacher')
    expect(roleAfterAreas('deputy_lead', 2)).toBe('unchanged')
    expect(roleAfterAreas('teacher', 0)).toBe('unchanged')
    expect(roleAfterAreas('faglig_leder', 1)).toBe('unchanged')
    expect(roleAfterAreas('office', 0)).toBe('unchanged')
  })
})

describe('areasNeedingClass (AC-5)', () => {
  it('names the held areas whose offered classes include the class', () => {
    const held = [
      { area: 'mc', offeredClasses: ['A2', 'A'] },
      { area: 'tractor', offeredClasses: [] },
    ] as const
    expect(areasNeedingClass('A2', held)).toEqual(['mc'])
    expect(areasNeedingClass('A1', held)).toEqual([])
    expect(areasNeedingClass('T', held)).toEqual([])
  })
})

describe('the deputy area forms (AC-10, AC-11)', () => {
  const memberId = '0192a4f0-0000-7000-8000-000000000001'

  it('needs the practice ticked and a known area', () => {
    expect(
      assignDeputyAreaForm.safeParse({
        memberId,
        area: 'mc',
        practiceConfirmed: true,
      }).success,
    ).toBe(true)
    const unticked = assignDeputyAreaForm.safeParse({
      memberId,
      area: 'mc',
      practiceConfirmed: false,
    })
    expect(unticked.error?.issues.map((i) => i.message)).toEqual([
      'practice_required',
    ])
    expect(
      assignDeputyAreaForm.safeParse({
        memberId,
        area: 'bus',
        practiceConfirmed: true,
      }).success,
    ).toBe(false)
    expect(
      endDeputyAreaForm.safeParse({ assignmentId: memberId }).success,
    ).toBe(true)
  })
})
