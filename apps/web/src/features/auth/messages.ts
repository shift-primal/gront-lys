import { retryMinutes } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { z } from 'zod'
import type { AuthFailure } from './client'

type Failure = AuthFailure

// One message for a wrong password and an unknown email (AC-2), the minutes left when the
// throttle or the IP limit refuses (AC-3), and a plain retry line for anything else.
export function signInFailureMessage(answer: Failure): string {
  if (answer.status === 429) {
    const minutes = retryMinutes(answer.retryAfterSeconds ?? 60)
    return minutes === 1
      ? m.sign_in_throttled_one()
      : m.sign_in_throttled({ minutes })
  }
  if (answer.status === 401 || answer.status === 400) return m.sign_in_failed()
  return m.sign_in_error()
}

// The code step's answers (spec 0014, AC-3). `restart` sends the person back to the password:
// the step expired, or it took five wrong codes and Better Auth ended it.
export function codeFailureMessage(
  answer: Failure,
  kind: 'app' | 'recovery',
): { readonly text: string; readonly restart: boolean } {
  switch (answer.code) {
    case 'INVALID_CODE':
      return { text: m.two_factor_code_wrong(), restart: false }
    case 'INVALID_BACKUP_CODE':
      return { text: m.two_factor_recovery_wrong(), restart: false }
    case 'INVALID_TWO_FACTOR_COOKIE':
      return { text: m.two_factor_code_expired(), restart: true }
    case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
      return { text: m.two_factor_code_too_many(), restart: true }
    case 'CODE_LOCKED': {
      const minutes = retryMinutes(answer.retryAfterSeconds ?? 60)
      const text =
        minutes === 1
          ? m.two_factor_code_locked_one()
          : m.two_factor_code_locked({ minutes })
      return { text, restart: false }
    }
  }
  if (answer.status === 429) {
    return { text: signInFailureMessage(answer), restart: false }
  }
  if (answer.status === 401 || answer.status === 400) {
    const text =
      kind === 'app' ? m.two_factor_code_wrong() : m.two_factor_recovery_wrong()
    return { text, restart: false }
  }
  return { text: m.sign_in_error(), restart: false }
}

// A password asked on a signed in session (spec 0014, AC-1, AC-5, AC-9): Better Auth answers a
// wrong one with INVALID_PASSWORD, and five wrong ones in 15 minutes stop the account's checks.
export function setupFailureMessage(answer: Failure): string {
  if (answer.code === 'INVALID_PASSWORD') return m.two_factor_password_wrong()
  if (answer.code === 'PASSWORD_THROTTLED') {
    const minutes = retryMinutes(answer.retryAfterSeconds ?? 60)
    return minutes === 1
      ? m.password_check_throttled_one()
      : m.password_check_throttled({ minutes })
  }
  if (answer.status === 429) return signInFailureMessage(answer)
  return m.sign_in_error()
}

// "Bytt passord" (AC-9): the new password's own refusals, then the password check's.
export function changePasswordFailureMessage(answer: Failure): string {
  if (answer.code === 'PASSWORD_BREACHED') return m.reset_breached()
  if (answer.code === 'PASSWORD_TOO_SHORT') return m.reset_too_short()
  if (answer.code === 'PASSWORD_TOO_LONG') return m.reset_too_long()
  return setupFailureMessage(answer)
}

// Only the known values map to a notice; anything else shows nothing (spec 0006, spec 0008
// AC-11).
export function signInNotice(melding: string | undefined): string | undefined {
  if (melding === 'passord-endret') return m.sign_in_password_changed()
  if (melding === 'passord-satt') return m.sign_in_password_set()
  return undefined
}

export function emailSchema() {
  return z
    .string()
    .trim()
    .min(1, m.field_email_missing())
    .pipe(z.email(m.field_email_invalid()))
}

// The first message of a field's errors, whether Zod gave an issue or a plain string.
export function firstError(errors: readonly unknown[]): string | undefined {
  for (const error of errors) {
    if (typeof error === 'string') return error
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const { message } = error as { message: unknown }
      if (typeof message === 'string') return message
    }
  }
  return undefined
}
