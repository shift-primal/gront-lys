import { describe, expect, it } from 'vitest'
import { schoolAccess } from '../../src/tenancy/access.ts'

const active = {
  role: 'teacher',
  status: 'active',
  anonymisedAt: undefined,
} as const
const leader = { ...active, role: 'faglig_leder' } as const

describe('schoolAccess', () => {
  it('gives an active member full access to an active school', () => {
    expect(schoolAccess({ status: 'active' }, active)).toEqual({
      ok: true,
      value: { access: 'full' },
    })
    expect(schoolAccess({ status: 'active' }, leader)).toEqual({
      ok: true,
      value: { access: 'full' },
    })
  })

  it('pauses an active member of a suspended school, the faglig leder too', () => {
    for (const member of [active, leader]) {
      expect(schoolAccess({ status: 'suspended' }, member)).toEqual({
        ok: false,
        error: 'paused',
      })
    }
  })

  it('lets the active faglig leder read a closed school, read only (AC-18)', () => {
    expect(schoolAccess({ status: 'closed' }, leader)).toEqual({
      ok: true,
      value: { access: 'read_only' },
    })
  })

  it.each([
    ['an unknown school', undefined, active],
    ['a teacher of a closed school', { status: 'closed' }, active],
    [
      'a deputy lead of a closed school',
      { status: 'closed' },
      { ...active, role: 'deputy_lead' },
    ],
    [
      'an office member of a closed school',
      { status: 'closed' },
      { ...active, role: 'office' },
    ],
    [
      'a deactivated faglig leder of a closed school',
      { status: 'closed' },
      { ...leader, status: 'deactivated' },
    ],
    [
      'an invited faglig leder of a closed school',
      { status: 'closed' },
      { ...leader, status: 'invited' },
    ],
    ['a non member of a closed school', { status: 'closed' }, undefined],
    ['no member', { status: 'active' }, undefined],
    [
      'a no_login member',
      { status: 'active' },
      { ...active, status: 'no_login' },
    ],
    [
      'an invited member',
      { status: 'active' },
      { ...active, status: 'invited' },
    ],
    [
      'a deactivated member',
      { status: 'active' },
      { ...active, status: 'deactivated' },
    ],
    [
      'an anonymised member',
      { status: 'active' },
      { ...active, status: 'deactivated', anonymisedAt: new Date() },
    ],
    ['a non member of a suspended school', { status: 'suspended' }, undefined],
    [
      'a deactivated member of a suspended school',
      { status: 'suspended' },
      { ...active, status: 'deactivated' },
    ],
    [
      'an invited member of a suspended school',
      { status: 'suspended' },
      { ...active, status: 'invited' },
    ],
    [
      'an anonymised member of a suspended school',
      { status: 'suspended' },
      { ...active, status: 'deactivated', anonymisedAt: new Date() },
    ],
  ] as const)('returns not_found for %s', (_, school, member) => {
    expect(schoolAccess(school, member)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })
})
