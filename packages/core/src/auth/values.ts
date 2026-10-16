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
  // Two factor, step up and account settings (spec 0014, AC-13).
  'two_factor_enabled',
  'two_factor_disabled',
  'two_factor_reset',
  'backup_codes_generated',
  'backup_code_used',
  'step_up_confirmed',
  'step_up_failed',
  'password_changed',
  'email_change_requested',
  'email_changed',
  'trusted_browsers_forgotten',
] as const

export type AccountEventKind = (typeof accountEventKinds)[number]

export const accountEventKindSchema = z.enum(accountEventKinds)

// Set only on `sign_in_failed`, and always there.
// `wrong_code` and `code_locked` are the two factor code step (spec 0014, AC-13).
export const signInFailedReasons = [
  'wrong_password',
  'throttled',
  'wrong_code',
  'code_locked',
] as const

export type SignInFailedReason = (typeof signInFailedReasons)[number]

// Passwords: 12 to 128 characters (AC-8). Better Auth enforces the same bounds on its endpoints.
export const minPasswordLength = 12
export const maxPasswordLength = 128

// Sessions last 7 days and slide at most once per 5 minutes (AC-4).
export const sessionExpiresInSeconds = 7 * 24 * 60 * 60
export const sessionUpdateAgeSeconds = 5 * 60

// A step up trusts its session for 10 minutes (spec 0014, AC-7).
export const stepUpWindowMs = 10 * 60 * 1000

// A remembered browser skips the code for 30 days (AC-6), and the code step lasts 10 minutes
// (AC-3).
export const trustedBrowserDays = 30
export const codeStepSeconds = 10 * 60

// The two links of an email change (AC-10): the old address approves, the new one confirms.
export const emailChangeSteps = ['approve_old', 'confirm_new'] as const
export type EmailChangeStep = (typeof emailChangeSteps)[number]
