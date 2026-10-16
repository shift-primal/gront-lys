import { z } from 'zod'
import { err, ok, type Result } from '../result.ts'
import type { EmailChangeStep } from './values.ts'

// Changing the sign in email (spec 0014, AC-10): two links when the current address is
// verified (the old address approves, then the new one confirms), one when it never was.

// Each link lasts one hour and works once.
export const emailChangeLinkMs = 60 * 60 * 1000

// Stored lower cased, at most 254 characters.
export const newEmailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform((email) => email.toLowerCase())

export const emailChangeForm = z.object({ newEmail: newEmailSchema })

// Where the first email goes: the current address when it is verified, else the new one.
export function emailChangeStart(input: {
  readonly currentEmail: string
  readonly currentVerified: boolean
  readonly newEmail: string
}): Result<{ readonly step: EmailChangeStep }, 'same_email'> {
  if (input.currentEmail.trim().toLowerCase() === input.newEmail) {
    return err('same_email')
  }
  return ok({ step: input.currentVerified ? 'approve_old' : 'confirm_new' })
}

export type EmailLinkOutcome =
  | { readonly next: 'check_new' }
  | { readonly next: 'changed' }

// What a live link does: the old address's approval sends the confirm link to the new one, the
// new address's confirmation changes the email. An expired link is no link.
export function emailLinkStep(input: {
  readonly step: EmailChangeStep
  readonly expiresAt: Date
  readonly now: Date
}): Result<EmailLinkOutcome, 'invalid_link'> {
  if (input.expiresAt.getTime() <= input.now.getTime()) {
    return err('invalid_link')
  }
  return ok(
    input.step === 'approve_old' ? { next: 'check_new' } : { next: 'changed' },
  )
}
