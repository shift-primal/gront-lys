import { describe, expect, it } from 'vitest'
import { schoolAccess } from '../../src/tenancy/access.ts'

const active = { status: 'active', anonymisedAt: undefined } as const

describe('schoolAccess', () => {
  it('lets an active member into an active school', () => {
    expect(schoolAccess({ status: 'active' }, active)).toEqual({
      ok: true,
      value: undefined,
    })
  })

  it('pauses an active member of a suspended school', () => {
    expect(schoolAccess({ status: 'suspended' }, active)).toEqual({
      ok: false,
      error: 'paused',
    })
  })

  it.each([
    ['an unknown school', undefined, active],
    ['a closed school', { status: 'closed' }, active],
    ['no member', { status: 'active' }, undefined],
    [
      'a no_login member',
      { status: 'active' },
      { status: 'no_login', anonymisedAt: undefined },
    ],
    [
      'an invited member',
      { status: 'active' },
      { status: 'invited', anonymisedAt: undefined },
    ],
    [
      'a deactivated member',
      { status: 'active' },
      { status: 'deactivated', anonymisedAt: undefined },
    ],
    [
      'an anonymised member',
      { status: 'active' },
      { status: 'deactivated', anonymisedAt: new Date() },
    ],
    ['a non member of a suspended school', { status: 'suspended' }, undefined],
    [
      'a deactivated member of a suspended school',
      { status: 'suspended' },
      { status: 'deactivated', anonymisedAt: undefined },
    ],
    [
      'an invited member of a suspended school',
      { status: 'suspended' },
      { status: 'invited', anonymisedAt: undefined },
    ],
    [
      'an anonymised member of a suspended school',
      { status: 'suspended' },
      { status: 'deactivated', anonymisedAt: new Date() },
    ],
  ] as const)('returns not_found for %s', (_, school, member) => {
    expect(schoolAccess(school, member)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })
})
