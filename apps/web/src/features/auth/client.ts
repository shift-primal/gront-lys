// Browser side calls to the four allowed `/api/auth/*` endpoints (spec 0006, AC-17). Plain
// fetch: the session lives in the httpOnly cookie, so nothing here ever sees a token.

const json = { 'content-type': 'application/json' }

export type AuthAnswer =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly status: number
      readonly code?: string
      readonly retryAfterSeconds?: number
    }

async function post(path: string, body: unknown): Promise<AuthAnswer> {
  const response = await fetch(`/api/auth${path}`, {
    method: 'POST',
    headers: json,
    credentials: 'same-origin',
    body: JSON.stringify(body),
  })
  if (response.ok) return { ok: true }
  const parsed = (await response.json().catch(() => undefined)) as
    | { code?: unknown; retryAfterSeconds?: unknown }
    | undefined
  const header = Number(response.headers.get('x-retry-after'))
  return {
    ok: false,
    status: response.status,
    code: typeof parsed?.code === 'string' ? parsed.code : undefined,
    retryAfterSeconds:
      typeof parsed?.retryAfterSeconds === 'number'
        ? parsed.retryAfterSeconds
        : Number.isFinite(header) && header > 0
          ? header
          : undefined,
  }
}

export function signInWithEmail(input: {
  readonly email: string
  readonly password: string
}): Promise<AuthAnswer> {
  return post('/sign-in/email', input)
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
// ours) drops every cached page.
export async function signOut(to = '/logg-inn'): Promise<void> {
  await post('/sign-out', {})
  window.location.assign(to)
}
