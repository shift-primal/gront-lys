import { createHmac, hkdfSync } from 'node:crypto'
import { type ThrottleKind, throttleKeyPrefixes } from '@gront-lys/core/auth'

export type ThrottleKeys = Readonly<Record<ThrottleKind, string>>

// The HMAC key comes from BETTER_AUTH_SECRET through HKDF (info `email-throttle`), so there is no
// new secret, and no plain email is ever stored (spec 0006, value sourcing).
export function throttleHasher(secret: string) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'email-throttle', 32))
  const hash = (value: string) =>
    createHmac('sha256', key).update(value).digest('base64url')

  return (email: string, ip: string | undefined): ThrottleKeys => {
    const normalised = normaliseEmail(email)
    return {
      email_ip: `${throttleKeyPrefixes.email_ip}${hash(`${normalised}:${ip ?? 'unknown'}`)}`,
      email: `${throttleKeyPrefixes.email}${hash(normalised)}`,
      reset_email: `${throttleKeyPrefixes.reset_email}${hash(normalised)}`,
    }
  }
}

export type ThrottleHasher = ReturnType<typeof throttleHasher>

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase()
}
