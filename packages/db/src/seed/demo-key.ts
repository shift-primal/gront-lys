import { createHmac } from 'node:crypto'

// The demo accounts' one authenticator key (spec 0017, AC-10), made from DEMO_PASSWORD so each
// environment has its own and no new secret is needed. Better Auth uses the stored text's bytes
// as the TOTP key, the same 32 hex characters the e2e helper stores.
export function demoTotpKey(demoPassword: string): string {
  return createHmac('sha256', demoPassword)
    .update('gront-lys demo totp')
    .digest('hex')
    .slice(0, 32)
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

// The key as an authenticator app takes it typed in: base32 (RFC 4648) of its bytes, no padding.
export function base32(text: string): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of Buffer.from(text, 'utf8')) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31]
  return out
}

// The same link Better Auth's setup shows as a QR code, for an app that takes a link.
export function demoTotpLink(key: string): string {
  const label = encodeURIComponent('Grønt Lys demo')
  return `otpauth://totp/${label}?secret=${base32(key)}&issuer=${label}&digits=6&period=30`
}
