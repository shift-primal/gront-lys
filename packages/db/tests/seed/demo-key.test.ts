import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { base32, demoTotpKey, demoTotpLink } from '../../src/seed/demo-key.ts'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function fromBase32(text: string): Buffer {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of text) {
    value = (value << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

// RFC 6238 as an authenticator app and Better Auth compute it (SHA-1, 30 seconds, 6 digits).
function totp(key: Buffer, at: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const offset = (mac.at(-1) ?? 0) & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(
    6,
    '0',
  )
}

describe('the demo authenticator key (spec 0017, AC-10)', () => {
  it('is 32 hex characters, the same for the same password and apart per environment', () => {
    const key = demoTotpKey('passord-for-utvikling')
    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(demoTotpKey('passord-for-utvikling')).toBe(key)
    expect(demoTotpKey('et-annet-passord-for-staging')).not.toBe(key)
  })

  it('encodes base32 as RFC 4648 does, without padding', () => {
    expect(base32('')).toBe('')
    expect(base32('f')).toBe('MY')
    expect(base32('foobar')).toBe('MZXW6YTBOI')
  })

  it('gives a link whose code is the one the stored key gives, as sign in checks it', () => {
    const key = demoTotpKey('passord-for-utvikling')
    const link = new URL(demoTotpLink(key))
    expect(link.protocol).toBe('otpauth:')
    expect(decodeURIComponent(link.searchParams.get('issuer') ?? '')).toBe(
      'Grønt Lys demo',
    )
    const secret = link.searchParams.get('secret') ?? ''
    const at = Date.UTC(2026, 9, 16, 12)
    expect(totp(fromBase32(secret), at)).toBe(
      totp(Buffer.from(key, 'utf8'), at),
    )
  })
})
