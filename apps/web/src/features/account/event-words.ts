import type { AccountEventKind, SignInFailedReason } from '@gront-lys/core/auth'
import { m } from '@gront-lys/i18n/messages'

// "Hendelser på kontoen" in plain bokmål (spec 0016, AC-11, AC-12): one message per kind, and a
// failed sign in says why. A unit test fails on a kind or reason without words.
export const accountEventWords: Readonly<
  Record<Exclude<AccountEventKind, 'sign_in_failed'>, () => string>
> = {
  sign_in: m.account_event_sign_in,
  sign_out: m.account_event_sign_out,
  session_revoked: m.account_event_session_revoked,
  reset_requested: m.account_event_reset_requested,
  reset_done: m.account_event_reset_done,
  password_set: m.account_event_password_set,
  invite_accepted: m.account_event_invite_accepted,
  two_factor_enabled: m.account_event_two_factor_enabled,
  two_factor_disabled: m.account_event_two_factor_disabled,
  two_factor_reset: m.account_event_two_factor_reset,
  backup_codes_generated: m.account_event_backup_codes_generated,
  backup_code_used: m.account_event_backup_code_used,
  step_up_confirmed: m.account_event_step_up_confirmed,
  step_up_failed: m.account_event_step_up_failed,
  password_changed: m.account_event_password_changed,
  email_change_requested: m.account_event_email_change_requested,
  email_changed: m.account_event_email_changed,
  trusted_browsers_forgotten: m.account_event_trusted_browsers_forgotten,
}

export const signInFailedWords: Readonly<
  Record<SignInFailedReason, () => string>
> = {
  wrong_password: m.account_event_reason_wrong_password,
  throttled: m.account_event_reason_throttled,
  wrong_code: m.account_event_reason_wrong_code,
  code_locked: m.account_event_reason_code_locked,
}

export function accountEventText(event: {
  readonly kind: AccountEventKind
  readonly reason?: SignInFailedReason
}): string {
  if (event.kind !== 'sign_in_failed') return accountEventWords[event.kind]()
  // The database requires a reason on every failed sign in; the fallback only satisfies the type.
  return m.account_event_sign_in_failed({
    reason: event.reason
      ? signInFailedWords[event.reason]()
      : m.account_event_reason_unknown(),
  })
}
