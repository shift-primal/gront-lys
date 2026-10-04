import { describe, expect, it } from 'vitest'
import {
  canCloseSchool,
  schoolStatusChange,
} from '../../src/tenancy/school-status.ts'

describe('schoolStatusChange (spec 0008, AC-14)', () => {
  it('pauses an active school and resumes a paused one', () => {
    expect(schoolStatusChange('active', 'suspended')).toEqual({
      ok: true,
      value: 'suspended',
    })
    expect(schoolStatusChange('suspended', 'active')).toEqual({
      ok: true,
      value: 'active',
    })
  })

  it('refuses a move to the status it already has', () => {
    expect(schoolStatusChange('active', 'active')).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    expect(schoolStatusChange('suspended', 'suspended')).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
  })

  it('never moves a closed school', () => {
    expect(schoolStatusChange('closed', 'active')).toEqual({
      ok: false,
      error: 'school_closed',
    })
  })
})

describe('canCloseSchool (spec 0008, AC-14)', () => {
  const school = { status: 'active' as const, slug: 'fjordbyen' }

  it('closes only when the slug is typed exactly', () => {
    expect(canCloseSchool(school, 'fjordbyen')).toEqual({
      ok: true,
      value: undefined,
    })
    expect(canCloseSchool(school, ' fjordbyen ')).toEqual({
      ok: true,
      value: undefined,
    })
    expect(canCloseSchool(school, 'Fjordbyen')).toEqual({
      ok: false,
      error: 'confirm_mismatch',
    })
    expect(canCloseSchool(school, '')).toEqual({
      ok: false,
      error: 'confirm_mismatch',
    })
  })

  it('closes a paused school too, but never one that is closed', () => {
    expect(
      canCloseSchool({ ...school, status: 'suspended' }, 'fjordbyen').ok,
    ).toBe(true)
    expect(
      canCloseSchool({ ...school, status: 'closed' }, 'fjordbyen'),
    ).toEqual({
      ok: false,
      error: 'school_closed',
    })
  })
})
