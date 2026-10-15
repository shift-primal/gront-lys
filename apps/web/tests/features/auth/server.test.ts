import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  const pooledDb = { name: 'pooled db' }
  const getSession = vi.fn()
  return {
    pooledDb,
    getSession,
    createPooledDb: vi.fn((_url: string) => ({ db: pooledDb })),
    createAuth: vi.fn((_deps: unknown) => ({
      api: { getSession },
      handler: vi.fn(),
    })),
    captureException: vi.fn(),
    captureMessage: vi.fn(),
    request: { current: new Request('http://localhost/') },
  }
})
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  createPooledDb: fake.createPooledDb,
}))
vi.mock('../../../src/features/auth/auth.ts', () => ({
  createAuth: fake.createAuth,
}))
vi.mock('@sentry/tanstackstart-react', () => ({
  captureException: fake.captureException,
  captureMessage: fake.captureMessage,
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => fake.request.current,
}))

const pooled =
  'postgresql://app:pw@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=verify-full'
const env = {
  APP_ENV: 'production',
  APP_URL: 'https://grontlys.example.no',
  DATABASE_URL: pooled,
  DATABASE_URL_PLATFORM:
    'postgresql://platform:pw@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=verify-full',
  DATABASE_URL_UNPOOLED:
    'postgresql://owner:pw@ep-x.eu-central-1.aws.neon.tech/db?sslmode=verify-full',
  SENTRY_DSN: 'https://key@o1.ingest.de.sentry.io/1',
  LOG_LEVEL: 'fatal',
  BETTER_AUTH_SECRET: 'a-test-secret-that-is-at-least-32-characters-long',
  BETTER_AUTH_URL: 'https://grontlys.example.no',
}

type AuthDepsSeen = {
  readonly db: unknown
  readonly secret: string
  readonly baseURL: string
  readonly secureCookies: boolean
  readonly reportError: (error: unknown) => void
  readonly reportWarning: (message: string) => void
}

function authDeps(): AuthDepsSeen {
  const [deps] = fake.createAuth.mock.calls[0] ?? []
  return deps as AuthDepsSeen
}

// A fresh module each time: the context is built once per process and cached.
async function freshContext(overrides: Partial<typeof env> = {}) {
  for (const [name, value] of Object.entries({ ...env, ...overrides })) {
    vi.stubEnv(name, value)
  }
  vi.resetModules()
  const { serverContext } = await import('../../../src/features/auth/server.ts')
  return serverContext
}

beforeEach(() => {
  fake.createPooledDb.mockClear()
  fake.createAuth.mockClear()
  fake.getSession.mockReset()
  fake.captureException.mockClear()
  fake.captureMessage.mockClear()
  fake.request.current = new Request('http://localhost/')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('serverContext (spec 0006)', () => {
  it.each([
    ['production', true],
    ['staging', true],
    ['development', false],
  ] as const)(
    'sets Secure cookies for APP_ENV=%s to %s (AC-1)',
    async (appEnv, secure) => {
      const serverContext = await freshContext({ APP_ENV: appEnv })

      serverContext()

      expect(authDeps().secureCookies).toBe(secure)
    },
  )

  it('gives Better Auth the secret, the public origin and the pooled app role database', async () => {
    const serverContext = await freshContext()

    const context = serverContext()

    expect(fake.createPooledDb).toHaveBeenCalledWith(pooled, { max: 5 })
    expect(authDeps()).toMatchObject({
      db: fake.pooledDb,
      secret: env.BETTER_AUTH_SECRET,
      baseURL: env.BETTER_AUTH_URL,
    })
    expect(context.db).toBe(fake.pooledDb)
  })

  it('builds once and hands back the same context after that', async () => {
    const serverContext = await freshContext()

    const first = serverContext()
    const second = serverContext()

    expect(second).toBe(first)
    expect(fake.createAuth).toHaveBeenCalledOnce()
    expect(fake.createPooledDb).toHaveBeenCalledOnce()
  })

  it('refuses to build with a bad auth env, before Better Auth starts', async () => {
    const serverContext = await freshContext({
      BETTER_AUTH_SECRET: 'too-short',
    })

    expect(() => serverContext()).toThrow(/Invalid environment/)
    expect(fake.createAuth).not.toHaveBeenCalled()
  })

  it('reports an unexpected error to Sentry, and a breach check warning as a warning (AC-8)', async () => {
    const serverContext = await freshContext()
    serverContext()
    const error = new Error('event write failed')

    authDeps().reportError(error)
    authDeps().reportWarning('breach check timed out')

    expect(fake.captureException).toHaveBeenCalledWith(error)
    expect(fake.captureMessage).toHaveBeenCalledWith(
      'breach check timed out',
      'warning',
    )
  })
})

describe('resolveSession (AC-4, AC-17)', () => {
  it('reads the session through auth.api with the current request’s cookie', async () => {
    const serverContext = await freshContext()
    fake.request.current = new Request('http://localhost/konto', {
      headers: { cookie: 'better-auth.session_token=abc.def' },
    })
    fake.getSession.mockResolvedValue(undefined)

    await serverContext().resolveSession()

    const [input] = fake.getSession.mock.calls[0] ?? []
    expect((input as { headers: Headers }).headers.get('cookie')).toBe(
      'better-auth.session_token=abc.def',
    )
  })

  it('keeps only the user and session ids, never the token', async () => {
    const serverContext = await freshContext()
    fake.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'ola@example.no' },
      session: { id: 'session-1', token: 'secret-session-token' },
    })

    const signedIn = await serverContext().resolveSession()

    expect(signedIn).toEqual({ userId: 'user-1', sessionId: 'session-1' })
  })

  it('counts an expired, ended or missing session as signed out', async () => {
    const serverContext = await freshContext()
    fake.getSession.mockResolvedValue(null)

    const context = serverContext()

    await expect(context.resolveSession()).resolves.toBeUndefined()
    await expect(context.account.resolveSession()).resolves.toBeUndefined()
    await expect(context.school.resolveSession()).resolves.toBeUndefined()
  })

  it('gives school functions the signed in account and session from the same lookup (AC-13)', async () => {
    const serverContext = await freshContext()
    fake.getSession.mockResolvedValue({
      user: { id: 'user-1' },
      session: { id: 'session-1' },
    })

    const context = serverContext()

    await expect(context.school.resolveSession()).resolves.toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
    })
    expect(context.school.db).toBe(fake.pooledDb)
    expect(context.account.db).toBe(fake.pooledDb)
  })
})
