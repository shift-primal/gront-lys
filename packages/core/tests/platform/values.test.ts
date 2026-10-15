import { describe, expect, it } from 'vitest'
import {
  platformActions,
  platformEventKindSchema,
  platformEventKinds,
} from '../../src/platform/values.ts'

describe('platform values (spec 0008)', () => {
  it('records exactly the eleven admin event kinds (AC-15, spec 0014 AC-12)', () => {
    expect([...platformEventKinds].sort()).toEqual(
      [
        'admin_created',
        'dpa_recorded',
        'invite_resent',
        'invite_withdrawn',
        'leader_invited',
        'school_closed',
        'school_created',
        'school_paused',
        'school_renamed',
        'school_resumed',
        'two_factor_reset',
      ].sort(),
    )
    expect(platformEventKindSchema.safeParse('school_deleted').success).toBe(
      false,
    )
  })

  it('declares one platform action per admin function family (AC-3)', () => {
    expect(platformActions).toHaveLength(11)
    expect(new Set(platformActions).size).toBe(platformActions.length)
  })
})
