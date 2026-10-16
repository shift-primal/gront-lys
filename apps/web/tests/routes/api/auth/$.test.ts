import { beforeEach, describe, expect, it, vi } from 'vitest'

const authHandler = vi.hoisted(() =>
  vi.fn(async (_request: Request) => new Response('{"ok":true}')),
)
vi.mock('../../../../src/features/auth/server.ts', () => ({
  serverContext: () => ({ auth: { handler: authHandler } }),
}))

const { allowedAuthPaths } = await import(
  '../../../../src/features/auth/auth.ts'
)
const { Route } = await import('../../../../src/routes/api/auth/$.ts')

type Handler = (ctx: { request: Request }) => Promise<Response>

function handlers(): { GET: Handler; POST: Handler } {
  const options = Route.options as unknown as {
    server: { handlers: { GET: Handler; POST: Handler } }
  }
  return options.server.handlers
}

function call(method: 'GET' | 'POST', path: string): Promise<Response> {
  const request = new Request(`http://localhost:3000/api/auth${path}`, {
    method,
    ...(method === 'POST' ? { body: '{}' } : {}),
  })
  return handlers()[method]({ request })
}

beforeEach(() => {
  authHandler.mockClear()
})

describe('/api/auth/$ allow list (spec 0006 AC-17, spec 0014 AC-16)', () => {
  it('lets through exactly the ten: sign in, sign out, reset request and reset, the two factor paths and the password change', () => {
    expect([...allowedAuthPaths].sort()).toEqual([
      '/change-password',
      '/request-password-reset',
      '/reset-password',
      '/sign-in/email',
      '/sign-out',
      '/two-factor/disable',
      '/two-factor/enable',
      '/two-factor/generate-backup-codes',
      '/two-factor/verify-backup-code',
      '/two-factor/verify-totp',
    ])
  })

  it.each([
    '/sign-in/email',
    '/sign-out',
    '/request-password-reset',
    '/reset-password',
    '/two-factor/enable',
    '/two-factor/verify-totp',
    '/two-factor/verify-backup-code',
    '/two-factor/disable',
    '/two-factor/generate-backup-codes',
    '/change-password',
  ])('hands POST %s to Better Auth and returns its answer', async (path) => {
    const response = await call('POST', path)

    expect(authHandler).toHaveBeenCalledOnce()
    expect(new URL(authHandler.mock.calls[0]?.[0].url ?? '').pathname).toBe(
      `/api/auth${path}`,
    )
    expect(await response.text()).toBe('{"ok":true}')
  })

  it.each([
    '/get-session',
    '/list-sessions',
    '/revoke-session',
    '/revoke-sessions',
    '/revoke-other-sessions',
    '/update-user',
    '/change-email',
    '/delete-user',
    '/sign-up/email',
    '/send-verification-email',
    '/verify-email',
    '/two-factor/get-totp-uri',
    '/two-factor/view-backup-codes',
    '/two-factor/send-otp',
    '/two-factor/verify-otp',
    '/ok',
    '',
  ])('answers 404 to POST %s without reaching Better Auth', async (path) => {
    const response = await call('POST', path)

    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
    expect(authHandler).not.toHaveBeenCalled()
  })

  it.each(['/get-session', '/list-sessions', '/sign-in/email', '/sign-out'])(
    'answers 404 to GET %s, even on an allowed path',
    async (path) => {
      const response = await call('GET', path)

      expect(response.status).toBe(404)
      expect(authHandler).not.toHaveBeenCalled()
    },
  )

  it('matches the path exactly: no trailing slash, other case or extra segment', async () => {
    for (const path of [
      '/sign-in/email/',
      '/Sign-In/Email',
      '/sign-in/email/extra',
      '/sign-in',
    ]) {
      const response = await call('POST', path)
      expect(response.status, path).toBe(404)
    }
    expect(authHandler).not.toHaveBeenCalled()
  })

  it('reads the path only, so a query cannot smuggle a blocked endpoint through', async () => {
    const blocked = await call('POST', '/get-session?x=/sign-in/email')
    const allowed = await call('POST', '/sign-in/email?x=/get-session')

    expect(blocked.status).toBe(404)
    expect(allowed.status).toBe(200)
    expect(authHandler).toHaveBeenCalledOnce()
  })
})
