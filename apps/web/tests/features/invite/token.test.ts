import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  inviteLink,
  inviteTokenHash,
  inviteTokenSchema,
  newInviteToken,
} from '../../../src/features/invite/token.ts'

// Spec 0008: the invite token is 32 random bytes as base64url, only its SHA-256 is stored, and
// the link carries it in the fragment.
describe('newInviteToken', () => {
  it('makes 43 base64url characters from 32 random bytes', () => {
    const token = newInviteToken()

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
  })

  it('makes a new token every time', () => {
    const tokens = new Set(Array.from({ length: 50 }, newInviteToken))

    expect(tokens.size).toBe(50)
  })
})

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

describe('inviteTokenHash', () => {
  it('is the lowercase hex SHA-256 of the token, the only form the database holds', () => {
    const token = newInviteToken()

    expect(inviteTokenHash(token)).toBe(
      createHash('sha256').update(token).digest('hex'),
    )
    expect(inviteTokenHash(token)).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('inviteLink', () => {
  it('puts the token in the fragment of /invitasjon on the app origin, never in the query', () => {
    const link = new URL(inviteLink('https://app.example.no', 'a'.repeat(43)))

    expect(link.origin).toBe('https://app.example.no')
    expect(link.pathname).toBe('/invitasjon')
    expect(link.search).toBe('')
    expect(link.hash).toBe(`#t=${'a'.repeat(43)}`)
  })

  it('ignores any path on the base URL', () => {
    expect(inviteLink('https://app.example.no/x/', 'b'.repeat(43))).toBe(
      `https://app.example.no/invitasjon#t=${'b'.repeat(43)}`,
    )
  })
})
