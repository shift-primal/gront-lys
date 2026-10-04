import { z } from 'zod'

// The kinds an `account_event` row records (spec 0006, AC-11). They also generate the CHECK.
export const accountEventKinds = [
  'sign_in',
  'sign_in_failed',
  'sign_out',
  'session_revoked',
  'reset_requested',
  'reset_done',
  'password_set',
  // A faglig leder (later anyone) accepted an invite link (spec 0008, AC-11).
  'invite_accepted',
] as const

export type AccountEventKind = (typeof accountEventKinds)[number]

export const accountEventKindSchema = z.enum(accountEventKinds)

// Set only on `sign_in_failed`, and always there.
export const signInFailedReasons = ['wrong_password', 'throttled'] as const

export type SignInFailedReason = (typeof signInFailedReasons)[number]

// Passwords: 12 to 128 characters (AC-8). Better Auth enforces the same bounds on its endpoints.
export const minPasswordLength = 12
export const maxPasswordLength = 128

// Sessions last 7 days and slide at most once per 5 minutes (AC-4).
export const sessionExpiresInSeconds = 7 * 24 * 60 * 60
export const sessionUpdateAgeSeconds = 5 * 60
