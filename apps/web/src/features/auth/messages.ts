import { retryMinutes } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'
import { z } from 'zod'
import type { AuthAnswer } from './client'

type Failure = Extract<AuthAnswer, { ok: false }>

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
