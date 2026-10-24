import { createHmac, hkdfSync } from 'node:crypto'
import { type ThrottleKind, throttleKeyPrefixes } from '@gront-lys/core/auth'

export type ThrottleKeys = Readonly<
  Record<
    Exclude<
      ThrottleKind,
      | 'invite_ip'
      | 'member_invite'
      | 'member_reset'
      | 'step_up'
      | 'password_check'
      | 'email_change'
      | 'code_ip'
      | 'code'
      | 'print'
    >,
    string
  >
>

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

// The invite page's per IP key (spec 0008, AC-10): a keyed hash of the IP, never the IP itself,
// from the same secret through HKDF with its own info.
export function inviteThrottleKey(secret: string) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'invite-throttle', 32))
  return (ip: string | undefined): string =>
    `${throttleKeyPrefixes.invite_ip}${createHmac('sha256', key)
      .update(ip ?? 'unknown')
      .digest('base64url')}`
}

// A session's step up count (spec 0014, AC-7): a keyed hash of the session id, from the same
// secret through HKDF with its own info, so the key names no session.
export function stepUpThrottleKey(secret: string) {
  const key = Buffer.from(
    hkdfSync('sha256', secret, '', 'step-up-throttle', 32),
  )
  return (sessionId: string): string =>
    `${throttleKeyPrefixes.step_up}${createHmac('sha256', key)
      .update(sessionId)
      .digest('base64url')}`
}

// A session's password checks outside sign in (spec 0014, review): turning two factor on or off,
// new recovery codes and a password change share one count, keyed by a hash of the session id,
// so a stolen session can neither guess the password nor use up the owner's own tries.
export function passwordCheckThrottleKey(secret: string) {
  const key = Buffer.from(
    hkdfSync('sha256', secret, '', 'password-check-throttle', 32),
  )
  return (sessionId: string): string =>
    `${throttleKeyPrefixes.password_check}${createHmac('sha256', key)
      .update(sessionId)
      .digest('base64url')}`
}

// The sign in code step's two counts (spec 0014, AC-3): per account and IP, and per account from
// every IP. Keyed hashes from the same secret through HKDF with their own info, never an IP or id.
export function codeThrottleKeys(secret: string) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'code-throttle', 32))
  const hash = (value: string) =>
    createHmac('sha256', key).update(value).digest('base64url')
  return (
    userId: string,
    ip: string | undefined,
  ): { readonly code_ip: string; readonly code: string } => ({
    code_ip: `${throttleKeyPrefixes.code_ip}${hash(`${userId}:${ip ?? 'unknown'}`)}`,
    code: `${throttleKeyPrefixes.code}${hash(userId)}`,
  })
}
