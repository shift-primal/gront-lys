import { describe, expect, it } from 'vitest'
import { landingTarget } from '../../src/tenancy/landing.ts'

const a = { schoolId: 'id-a', slug: 'skole-a', access: 'full' } as const
const b = { schoolId: 'id-b', slug: 'skole-b', access: 'full' } as const
const paused = { schoolId: 'id-p', slug: 'skole-p', access: 'paused' } as const
const paused2 = {
  schoolId: 'id-q',
  slug: 'skole-q',
  access: 'paused',
} as const
const closed = {
  schoolId: 'id-c',
  slug: 'skole-c',
  access: 'read_only',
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

  it('opens the only open school when no last school is remembered', () => {
    expect(landingTarget({ lastSchoolId: undefined, schools: [a] })).toEqual({
      kind: 'school',
      slug: 'skole-a',
    })
  })

  it('shows the picker with two or more open schools and no usable last school', () => {
    expect(landingTarget({ lastSchoolId: undefined, schools: [a, b] })).toEqual(
      { kind: 'picker' },
    )
  })

  it('skips a paused or read only last school while a school with full access exists', () => {
    expect(
      landingTarget({ lastSchoolId: 'id-p', schools: [a, paused] }),
    ).toEqual({ kind: 'school', slug: 'skole-a' })
    expect(
      landingTarget({ lastSchoolId: 'id-c', schools: [closed, a] }),
    ).toEqual({ kind: 'school', slug: 'skole-a' })
    expect(
      landingTarget({ lastSchoolId: 'id-p', schools: [a, paused, b] }),
    ).toEqual({ kind: 'picker' })
  })

  describe('with no school open in full (AC-8)', () => {
    it('lands on the only suspended school, which then shows the paused notice', () => {
      expect(
        landingTarget({ lastSchoolId: undefined, schools: [paused] }),
      ).toEqual({ kind: 'school', slug: 'skole-p' })
    })

    it('lands on the only closed school, read only, for its former faglig leder', () => {
      expect(
        landingTarget({ lastSchoolId: 'id-c', schools: [closed] }),
      ).toEqual({ kind: 'school', slug: 'skole-c' })
    })

    it('opens the last school used when it is one of them', () => {
      expect(
        landingTarget({ lastSchoolId: 'id-q', schools: [paused, paused2] }),
      ).toEqual({ kind: 'school', slug: 'skole-q' })
      expect(
        landingTarget({ lastSchoolId: 'id-c', schools: [paused, closed] }),
      ).toEqual({ kind: 'school', slug: 'skole-c' })
    })

    it('shows the picker with two or more and no usable last school', () => {
      expect(
        landingTarget({ lastSchoolId: 'id-x', schools: [paused, paused2] }),
      ).toEqual({ kind: 'picker' })
      expect(
        landingTarget({ lastSchoolId: undefined, schools: [paused, closed] }),
      ).toEqual({ kind: 'picker' })
    })
  })

  it('has no school when there is nothing to open', () => {
    expect(landingTarget({ lastSchoolId: 'id-p', schools: [] })).toEqual({
      kind: 'no_school',
    })
    expect(landingTarget({ lastSchoolId: undefined, schools: [] })).toEqual({
      kind: 'no_school',
    })
  })

  it('sends a system admin with nothing to open to the admin area, and one with a school to it (spec 0008, AC-16)', () => {
    expect(
      landingTarget({
        lastSchoolId: undefined,
        schools: [],
        isSystemAdmin: true,
      }),
    ).toEqual({ kind: 'admin' })
    expect(
      landingTarget({
        lastSchoolId: undefined,
        schools: [paused],
        isSystemAdmin: true,
      }),
    ).toEqual({ kind: 'school', slug: paused.slug })
  })

  it('sends an account that must set up two factor there before anything else (spec 0014, AC-4)', () => {
    expect(
      landingTarget({
        lastSchoolId: 'id-a',
        schools: [a],
        isSystemAdmin: true,
        twoFactorSetupPending: true,
      }),
    ).toEqual({ kind: 'two_factor_setup' })
    expect(
      landingTarget({
        lastSchoolId: 'id-a',
        schools: [a],
        twoFactorSetupPending: false,
      }),
    ).toEqual({ kind: 'school', slug: a.slug })
  })
})
