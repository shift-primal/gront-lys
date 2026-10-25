// Browser side calls to the allowed `/api/auth/*` endpoints (spec 0006 AC-17, spec 0014 AC-16).
// Plain fetch: the session lives in the httpOnly cookie, so nothing here ever sees a token.

import { clearDrafts } from '#/features/drafts/storage'

const json = { 'content-type': 'application/json' }

export type AuthFailure = {
  readonly ok: false
  readonly status: number
  readonly code?: string
  readonly retryAfterSeconds?: number
  // Set on a call that needs "Bekreft at det er deg" first (spec 0014, AC-5, AC-9), the shape
  // `withStepUp` reads.
  readonly error?: 'step_up_required'
  readonly twoFactor?: boolean
}

export type AuthAnswer = { readonly ok: true } | AuthFailure

async function post(path: string, body: unknown): Promise<AuthAnswer> {
  const answer = await postFor(path, body)
  return answer.ok ? { ok: true } : answer
}

// The same, keeping the answer's body for the few endpoints whose body the page needs. No answer
// at all (offline, a dropped connection) is status 0, so the page shows its retry line instead of
// a rejected promise nobody catches (issue 164).
async function postFor(
  path: string,
  body: unknown,
): Promise<{ readonly ok: true; readonly body: unknown } | AuthFailure> {
  const response = await fetch(`/api/auth${path}`, {
    method: 'POST',
    headers: json,
    credentials: 'same-origin',
    body: JSON.stringify(body),
  }).catch(() => undefined)
  if (!response) return { ok: false, status: 0 }
  if (response.ok) {
    return { ok: true, body: await response.json().catch(() => undefined) }
  }
  const parsed = (await response.json().catch(() => undefined)) as
    | { code?: unknown; retryAfterSeconds?: unknown; twoFactor?: unknown }
    | undefined
  const header = Number(response.headers.get('x-retry-after'))
  const code = typeof parsed?.code === 'string' ? parsed.code : undefined
  return {
    ok: false,
    status: response.status,
    code,
    ...(code === 'STEP_UP_REQUIRED'
      ? {
          error: 'step_up_required' as const,
          twoFactor: parsed?.twoFactor === true,
        }
      : {}),
    retryAfterSeconds:
      typeof parsed?.retryAfterSeconds === 'number'
        ? parsed.retryAfterSeconds
        : Number.isFinite(header) && header > 0
          ? header
          : undefined,
  }
}

// A correct password on an account with two factor makes no session yet: the answer asks for
// the code step instead (spec 0014, AC-3).
export async function signInWithEmail(input: {
  readonly email: string
  readonly password: string
}): Promise<{ readonly ok: true; readonly codeStep: boolean } | AuthFailure> {
  const answer = await postFor('/sign-in/email', input)
  if (!answer.ok) return answer
  const body = answer.body as { twoFactorRedirect?: unknown } | undefined
  return { ok: true, codeStep: body?.twoFactorRedirect === true }
}

// The code step of a sign in, or the first code of the setup (spec 0014, AC-1, AC-3).
export function verifyTotp(input: {
  readonly code: string
  readonly trustDevice?: boolean
}): Promise<AuthAnswer> {
  return post('/two-factor/verify-totp', input)
}

// A recovery code in place of the app's code; each works once (AC-2, AC-3).
export function verifyBackupCode(input: {
  readonly code: string
  readonly trustDevice?: boolean
}): Promise<AuthAnswer> {
  return post('/two-factor/verify-backup-code', input)
}

export type TwoFactorSetup = {
  readonly totpURI: string
  readonly backupCodes: readonly string[]
}

// Starts the setup with the password (AC-1): the secret as an `otpauth://` link and the ten
// recovery codes. Two factor stays off until the first code passes.
export async function enableTwoFactor(
  password: string,
): Promise<({ readonly ok: true } & TwoFactorSetup) | AuthFailure> {
  const answer = await postFor('/two-factor/enable', { password })
  if (!answer.ok) return answer
  const body = answer.body as
    | { totpURI?: unknown; backupCodes?: unknown }
    | undefined
  const codes = Array.isArray(body?.backupCodes)
    ? body.backupCodes.filter((c): c is string => typeof c === 'string')
    : []
  if (typeof body?.totpURI !== 'string' || codes.length === 0) {
    return { ok: false, status: 500 }
  }
  return { ok: true, totpURI: body.totpURI, backupCodes: codes }
}

// Turns two factor off with the password (AC-5); on an account with it on, after a code step up.
export function disableTwoFactor(password: string): Promise<AuthAnswer> {
  return post('/two-factor/disable', { password })
}

// Ten new recovery codes in place of the old ones, shown once (AC-2).
export async function generateBackupCodes(
  password: string,
): Promise<
  { readonly ok: true; readonly backupCodes: readonly string[] } | AuthFailure
> {
  const answer = await postFor('/two-factor/generate-backup-codes', {
    password,
  })
  if (!answer.ok) return answer
  const body = answer.body as { backupCodes?: unknown } | undefined
  const codes = Array.isArray(body?.backupCodes)
    ? body.backupCodes.filter((c): c is string => typeof c === 'string')
    : []
  return codes.length === 0
    ? { ok: false, status: 500 }
    : { ok: true, backupCodes: codes }
}

// "Bytt passord" (AC-9). The server ends every other session whatever is sent here.
export function changePassword(input: {
  readonly currentPassword: string
  readonly newPassword: string
}): Promise<AuthAnswer> {
  return post('/change-password', { ...input, revokeOtherSessions: true })
}

export function requestPasswordReset(email: string): Promise<AuthAnswer> {
  return post('/request-password-reset', { email })
}

export function resetPassword(input: {
  readonly token: string
  readonly newPassword: string
}): Promise<AuthAnswer> {
  return post('/reset-password', input)
}

// Deletes the session on the server, then a full load of /logg-inn (or `to`, a fixed path of
// ours) drops every cached page. Every form draft in this browser goes first (spec 0040, AC-7).
export async function signOut(to = '/logg-inn'): Promise<void> {
  clearDrafts()
  await post('/sign-out', {})
  window.location.assign(to)
}
