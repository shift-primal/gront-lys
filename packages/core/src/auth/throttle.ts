// Sign in guessing is slowed down, never locked (spec 0006, AC-3), and reset emails are capped
// (AC-7). Every key counts in a fixed window that starts at its first attempt; a later attempt
// never moves the start. The invite page's calls share one count per IP (spec 0008, AC-10), and
// a school's invite emails share one count per school (spec 0010, AC-16). A session's step up
// answers share one count per session (spec 0014, AC-7), and so do the password tries of turning
// two factor on or off, new recovery codes and a password change (review). Wrong codes at the
// sign in code step count per account and IP, and more loosely per account (AC-3), like sign in.
// An account's email change requests share one count too, since each sends an email. A member's
// PDF printouts share one count, so nobody can keep the web process rendering (spec 0036, AC-3).
export const throttleKinds = [
  'email_ip',
  'email',
  'reset_email',
  'invite_ip',
  'member_invite',
  'member_reset',
  'step_up',
  'password_check',
  'email_change',
  'code_ip',
  'code',
  'print',
] as const

export type ThrottleKind = (typeof throttleKinds)[number]

const minute = 60 * 1000
const hour = 60 * minute

export const throttleWindowsMs: Readonly<Record<ThrottleKind, number>> = {
  email_ip: 15 * minute,
  email: 15 * minute,
  reset_email: 60 * minute,
  invite_ip: minute,
  member_invite: 24 * hour,
  member_reset: 15 * minute,
  step_up: 15 * minute,
  password_check: 15 * minute,
  email_change: 60 * minute,
  code_ip: 15 * minute,
  code: 60 * minute,
  print: 10 * minute,
}

// Attempts allowed per window before the next one is refused.
export const throttleLimits: Readonly<Record<ThrottleKind, number>> = {
  email_ip: 10,
  email: 50,
  reset_email: 3,
  invite_ip: 10,
  member_invite: 50,
  member_reset: 1,
  step_up: 5,
  password_check: 5,
  email_change: 3,
  code_ip: 10,
  code: 20,
  print: 20,
}

// The `rate_limit.key` prefix of each kind, followed by a keyed hash (never a plain email or IP),
// or for `member_invite` the school id and for `member_reset` the member id. `step_up` takes a
// keyed hash of the session id, `password_check` one of the session id too, `email_change` the
// account id itself, `code_ip` a keyed hash of the account id and IP, `code` one of the
// account id, and `print` the member id itself.
export const throttleKeyPrefixes: Readonly<Record<ThrottleKind, string>> = {
  email_ip: 'signin-email-ip:',
  email: 'signin-email:',
  reset_email: 'reset-email:',
  invite_ip: 'invite:',
  member_invite: 'member_invite:',
  member_reset: 'member_reset:',
  step_up: 'stepup:',
  password_check: 'pwcheck:',
  email_change: 'email_change:',
  code_ip: 'code-ip:',
  code: 'code:',
  print: 'utskrift:',
}

export type ThrottleCount = {
  // The count after this attempt, and the start of the window it was counted in (epoch ms).
  readonly count: number
  readonly windowStart: number
}

export type ThrottleVerdict =
  | { readonly refused: false }
  | {
      readonly refused: true
      readonly retryAfterSeconds: number
      // True only for the attempt that first went over: one `throttled` event per window.
      readonly first: boolean
    }

// Whether the next window starts with this attempt, given the stored window start.
export function windowIsOver(
  kind: ThrottleKind,
  windowStart: number,
  now: number,
): boolean {
  return now - windowStart >= throttleWindowsMs[kind]
}

export function throttleVerdict(
  kind: ThrottleKind,
  counted: ThrottleCount,
  now: number,
): ThrottleVerdict {
  const limit = throttleLimits[kind]
  if (counted.count <= limit) return { refused: false }
  const left = counted.windowStart + throttleWindowsMs[kind] - now
  return {
    refused: true,
    retryAfterSeconds: Math.max(1, Math.ceil(left / 1000)),
    first: counted.count === limit + 1,
  }
}

// The minutes in "Prøv igjen om N minutter", rounded up.
export function retryMinutes(retryAfterSeconds: number): number {
  return Math.max(1, Math.ceil(retryAfterSeconds / 60))
}
