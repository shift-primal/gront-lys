import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { emailLinkInput } from '../../../src/features/access/email-link-fn.ts'

// Spec 0014, AC-10: a link's token is checked for shape before anything runs.
describe('emailLinkInput', () => {
  const schema = emailLinkInput(z.object({}))
  const token = `${'A'.repeat(42)}_`

  it('accepts a 43 character base64url token', () => {
    expect(schema.safeParse({ token }).success).toBe(true)
  })

  it.each([
    ['missing', {}],
    ['too short', { token: 'A'.repeat(42) }],
    ['too long', { token: 'A'.repeat(44) }],
    ['not base64url', { token: `${'A'.repeat(42)}+` }],
  ])('refuses a token that is %s', (_, input) => {
    expect(schema.safeParse(input).success).toBe(false)
  })
})
