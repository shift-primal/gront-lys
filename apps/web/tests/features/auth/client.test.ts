import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enableTwoFactor,
  requestPasswordReset,
  resetPassword,
  signInWithEmail,
  signOut,
  verifyBackupCode,
  verifyTotp,
} from '../../../src/features/auth/client.ts'

const fetchMock = vi.fn<typeof fetch>()
const assign = vi.fn()

function answer(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): Response {
  const text =
    body === undefined
      ? null
      : typeof body === 'string'
        ? body
        : JSON.stringify(body)
  return new Response(text, { status, headers })
}

// The path, options and parsed body of the one request the client made.
function sent() {
  const [path, init] = fetchMock.mock.calls[0] ?? []
  return { path, init, body: JSON.parse(String(init?.body)) as unknown }
}

beforeEach(() => {
  fetchMock.mockReset()
  assign.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('window', { location: { assign } })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('signInWithEmail (spec 0006, AC-1, AC-17)', () => {
  it('posts the email and password as JSON to sign-in/email with the same origin cookie', async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true }))

    const result = await signInWithEmail({
      email: 'ola@example.no',
      password: 'passord-for-utvikling',
    })

    expect(result).toEqual({ ok: true, codeStep: false })
    const { path, init, body } = sent()
    expect(path).toBe('/api/auth/sign-in/email')
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
    })
    expect(body).toEqual({
      email: 'ola@example.no',
      password: 'passord-for-utvikling',
    })
  })

  it('hands back the status for a wrong password, so the page can show the one message (AC-2)', async () => {
    fetchMock.mockResolvedValue(
      answer(401, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'x' }),
    )

    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'feil-passord' }),
    ).resolves.toEqual({
      ok: false,
      status: 401,
      code: 'INVALID_EMAIL_OR_PASSWORD',
      retryAfterSeconds: undefined,
    })
  })

  it('reads the throttle code and the seconds left from the body (AC-3)', async () => {
    fetchMock.mockResolvedValue(
      answer(429, { code: 'EMAIL_THROTTLED', retryAfterSeconds: 840 }),
    )

    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'x' }),
    ).resolves.toEqual({
      ok: false,
      status: 429,
      code: 'EMAIL_THROTTLED',
      retryAfterSeconds: 840,
    })
  })

  it('falls back to the x-retry-after header when the IP limit refuses with no body time (AC-3)', async () => {
    fetchMock.mockResolvedValue(
      answer(429, { message: 'Too many requests' }, { 'x-retry-after': '42' }),
    )

    const result = await signInWithEmail({
      email: 'ola@example.no',
      password: 'x',
    })

    expect(result).toMatchObject({
      ok: false,
      status: 429,
      retryAfterSeconds: 42,
    })
  })

  it('prefers the body time over the header when both are there', async () => {
    fetchMock.mockResolvedValue(
      answer(
        429,
        { code: 'EMAIL_THROTTLED', retryAfterSeconds: 600 },
        { 'x-retry-after': '42' },
      ),
    )

    const result = await signInWithEmail({
      email: 'ola@example.no',
      password: 'x',
    })

    expect(result).toMatchObject({ retryAfterSeconds: 600 })
  })

  it('ignores a retry header that is not a positive number', async () => {
    for (const header of ['0', '-5', 'soon']) {
      fetchMock.mockResolvedValueOnce(
        answer(429, undefined, { 'x-retry-after': header }),
      )
      const result = await signInWithEmail({
        email: 'ola@example.no',
        password: 'x',
      })
      expect(result, header).toMatchObject({ retryAfterSeconds: undefined })
    }
  })

  it('copes with a body that is not JSON, or carries a code that is not text', async () => {
    fetchMock.mockResolvedValueOnce(answer(502, '<html>Bad gateway</html>'))
    fetchMock.mockResolvedValueOnce(answer(400, { code: 42 }))

    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'x' }),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      code: undefined,
      retryAfterSeconds: undefined,
    })
    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'x' }),
    ).resolves.toMatchObject({ status: 400, code: undefined })
  })

  it('answers status 0 when the request gets no answer at all, instead of throwing (issue 164)', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'x' }),
    ).resolves.toEqual({ ok: false, status: 0 })
    await expect(verifyTotp({ code: '123456' })).resolves.toEqual({
      ok: false,
      status: 0,
    })
  })
})

describe('requestPasswordReset and resetPassword (AC-7, AC-8)', () => {
  it('posts only the email to request-password-reset', async () => {
    fetchMock.mockResolvedValue(answer(200, { status: true }))

    await expect(requestPasswordReset('ola@example.no')).resolves.toEqual({
      ok: true,
    })
    expect(sent().path).toBe('/api/auth/request-password-reset')
    expect(sent().body).toEqual({ email: 'ola@example.no' })
  })

  it('posts the token and the new password to reset-password', async () => {
    fetchMock.mockResolvedValue(answer(200, { status: true }))

    await resetPassword({ token: 'abc', newPassword: 'et-nytt-langt-passord' })

    expect(sent().path).toBe('/api/auth/reset-password')
    expect(sent().body).toEqual({
      token: 'abc',
      newPassword: 'et-nytt-langt-passord',
    })
  })

  it('hands back the code for an expired or used token', async () => {
    fetchMock.mockResolvedValue(answer(400, { code: 'INVALID_TOKEN' }))

    await expect(
      resetPassword({ token: 'brukt', newPassword: 'et-nytt-langt-passord' }),
    ).resolves.toMatchObject({ ok: false, status: 400, code: 'INVALID_TOKEN' })
  })
})

describe('signOut (AC-6)', () => {
  it('ends the session on the server, then loads /logg-inn in full', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true }))

    await signOut()

    expect(sent().path).toBe('/api/auth/sign-out')
    expect(assign).toHaveBeenCalledWith('/logg-inn')
    expect(fetchMock.mock.invocationCallOrder[0]).toBeLessThan(
      assign.mock.invocationCallOrder[0] ?? 0,
    )
  })

  it('still goes to /logg-inn when the server answers with an error', async () => {
    fetchMock.mockResolvedValue(answer(500))

    await signOut()

    expect(assign).toHaveBeenCalledWith('/logg-inn')
  })
})

describe('the client as a whole (AC-17)', () => {
  it('only ever calls the four allowed endpoints', async () => {
    fetchMock.mockImplementation(async () => answer(200, {}))

    await signInWithEmail({ email: 'a@example.no', password: 'x' })
    await requestPasswordReset('a@example.no')
    await resetPassword({ token: 't', newPassword: 'et-nytt-langt-passord' })
    await signOut()

    expect(fetchMock.mock.calls.map(([path]) => path).sort()).toEqual([
      '/api/auth/request-password-reset',
      '/api/auth/reset-password',
      '/api/auth/sign-in/email',
      '/api/auth/sign-out',
    ])
  })
})

describe('two factor (spec 0014, AC-1, AC-3)', () => {
  it('reads Better Auth’s code step answer to a correct password', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { twoFactorRedirect: true, twoFactorMethods: ['totp'] }),
    )

    await expect(
      signInWithEmail({ email: 'ola@example.no', password: 'x' }),
    ).resolves.toEqual({ ok: true, codeStep: true })
  })

  it('posts the app code, or a recovery code, to its own path', async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true }))
    await expect(verifyTotp({ code: '123456' })).resolves.toEqual({ ok: true })
    expect(sent()).toMatchObject({
      path: '/api/auth/two-factor/verify-totp',
      body: { code: '123456' },
    })

    fetchMock.mockClear()
    await verifyBackupCode({ code: 'abcde-fghij' })
    expect(sent()).toMatchObject({
      path: '/api/auth/two-factor/verify-backup-code',
      body: { code: 'abcde-fghij' },
    })
  })

  it('hands back Better Auth’s code for a wrong code', async () => {
    fetchMock.mockResolvedValue(
      answer(401, { code: 'INVALID_CODE', message: 'Invalid code' }),
    )

    await expect(verifyTotp({ code: '000000' })).resolves.toEqual({
      ok: false,
      status: 401,
      code: 'INVALID_CODE',
      retryAfterSeconds: undefined,
    })
  })

  it('starts the setup with the password and returns the link and the ten codes', async () => {
    const backupCodes = Array.from({ length: 10 }, (_, i) => `kode${i}-abcde`)
    fetchMock.mockResolvedValue(
      answer(200, {
        method: 'totp',
        totpURI: 'otpauth://totp/x?secret=ABC',
        backupCodes,
      }),
    )

    await expect(enableTwoFactor('passord')).resolves.toEqual({
      ok: true,
      totpURI: 'otpauth://totp/x?secret=ABC',
      backupCodes,
    })
    expect(sent()).toMatchObject({
      path: '/api/auth/two-factor/enable',
      body: { password: 'passord' },
    })
  })

  it('treats a setup answer without a link or codes as a failure', async () => {
    fetchMock.mockResolvedValue(answer(200, { method: 'totp' }))

    await expect(enableTwoFactor('passord')).resolves.toEqual({
      ok: false,
      status: 500,
    })
  })
})
