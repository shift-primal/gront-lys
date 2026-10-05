import { newInviteToken } from '@gront-lys/db'
import { describe, expect, it } from 'vitest'
import { inviteTokenSchema } from '../../../src/features/invite/token.ts'

// Spec 0008: a token on the way in has the shape `newInviteToken` makes.
describe('inviteTokenSchema', () => {
  it('accepts a made token and refuses any other shape', () => {
    expect(inviteTokenSchema.safeParse(newInviteToken()).success).toBe(true)
    for (const bad of [
      '',
      'x'.repeat(42),
      'x'.repeat(44),
      `${'x'.repeat(42)}=`,
      `${'x'.repeat(42)}/`,
    ]) {
      expect(inviteTokenSchema.safeParse(bad).success, bad).toBe(false)
    }
  })
})
