import { describe, expect, it } from 'vitest'
import { landingTarget } from '../../src/tenancy/landing.ts'

const a = { schoolId: 'id-a', slug: 'skole-a', schoolStatus: 'active' } as const
const b = { schoolId: 'id-b', slug: 'skole-b', schoolStatus: 'active' } as const
const paused = {
  schoolId: 'id-p',
  slug: 'skole-p',
  schoolStatus: 'suspended',
} as const

describe('landingTarget', () => {
  it('opens the last school used when it is still open', () => {
    expect(landingTarget({ lastSchoolId: 'id-b', schools: [a, b] })).toEqual({
      kind: 'school',
      slug: 'skole-b',
    })
  })

  it('opens the only open school when the last one is gone', () => {
    expect(landingTarget({ lastSchoolId: 'id-x', schools: [a] })).toEqual({
      kind: 'school',
      slug: 'skole-a',
    })
  })

  it('skips a last school that is suspended', () => {
    expect(
      landingTarget({ lastSchoolId: 'id-p', schools: [a, paused] }),
    ).toEqual({ kind: 'school', slug: 'skole-a' })
  })

  it('shows the picker with two or more open schools and no usable last school', () => {
    expect(landingTarget({ lastSchoolId: undefined, schools: [a, b] })).toEqual(
      { kind: 'picker' },
    )
  })

  it('has no school when nothing is open', () => {
    expect(landingTarget({ lastSchoolId: 'id-p', schools: [paused] })).toEqual({
      kind: 'no_school',
    })
    expect(landingTarget({ lastSchoolId: undefined, schools: [] })).toEqual({
      kind: 'no_school',
    })
  })
})
