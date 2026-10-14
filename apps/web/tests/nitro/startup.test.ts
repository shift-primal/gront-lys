import { EnvError } from '@gront-lys/config/env'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const pools: { url: string; end: ReturnType<typeof vi.fn> }[] = []
  const pool = (url: string) => {
    const created = { url, end: vi.fn(async () => {}) }
    pools.push(created)
    return created
  }
  return {
    pools,
    pool,
    assertRlsBound: vi.fn(),
    verifyConnection: vi.fn(),
    log: { info: vi.fn(), fatal: vi.fn() },
    sentry: { init: vi.fn(), captureException: vi.fn(), flush: vi.fn() },
  }
})

vi.mock('nitro', () => ({ definePlugin: (plugin: unknown) => plugin }))
vi.mock('@sentry/tanstackstart-react', () => mocks.sentry)
vi.mock('@gront-lys/config/logger', () => ({ createLogger: () => mocks.log }))
vi.mock('@gront-lys/db', () => ({
  assertRlsBound: mocks.assertRlsBound,
  verifyConnection: mocks.verifyConnection,
  createPooledDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
  createPlatformDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
}))

const { default: startup } = await import('../../src/nitro/startup.ts')

const appUrl = 'postgresql://gront_lys_app:pw@ep-x-pooler.neon.tech/db'
const platformUrl =
  'postgresql://gront_lys_platform:pw@ep-x-pooler.neon.tech/db'
const directUrl = 'postgresql://gront_lys_owner:pw@ep-x.neon.tech/db'

function boot() {
  const hook = vi.fn()
  startup({ hooks: { hook } } as never)
  return hook
}

function requestHook(hook: ReturnType<typeof vi.fn>): () => Promise<unknown> {
  const [event, onRequest] = hook.mock.calls[0] ?? []
  expect(event).toBe('request')
  return onRequest
}

function responseHook(
  hook: ReturnType<typeof vi.fn>,
): (response: Response) => void {
  const call = hook.mock.calls.find(([event]) => event === 'response')
  if (!call) throw new Error('no response hook')
  return call[1]
}

describe('web startup plugin (AC-9)', () => {
  let exit: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.stubEnv('APP_ENV', 'development')
    vi.stubEnv('APP_URL', 'http://localhost:3000')
    vi.stubEnv('DATABASE_URL', appUrl)
    vi.stubEnv('DATABASE_URL_PLATFORM', platformUrl)
    vi.stubEnv('DATABASE_URL_UNPOOLED', directUrl)
    vi.stubEnv('SENTRY_DSN', '')
    vi.stubEnv('LOG_LEVEL', 'info')
    vi.stubEnv('BETTER_AUTH_SECRET', 'a'.repeat(32))
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000')
    mocks.pools.length = 0
    vi.clearAllMocks()
    mocks.verifyConnection.mockResolvedValue(undefined)
    mocks.assertRlsBound.mockResolvedValue(undefined)
    mocks.sentry.flush.mockResolvedValue(true)
    exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never)
  })

  afterEach(() => {
    exit.mockRestore()
    vi.unstubAllEnvs()
  })

  it('checks the app role, then the platform role, and logs web ready', async () => {
    boot()

    await vi.waitFor(() =>
      expect(mocks.log.info).toHaveBeenCalledWith(
        { env: 'development' },
        'web ready',
      ),
    )
    expect(
      mocks.assertRlsBound.mock.calls.map(([pool, label]) => [pool.url, label]),
    ).toEqual([
      [appUrl, 'app'],
      [platformUrl, 'platform'],
    ])
    expect(exit).not.toHaveBeenCalled()
  })

  it('holds every request until the role check has passed', async () => {
    let answer = () => {}
    mocks.verifyConnection.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve
        }),
    )
    let served = false

    const request = requestHook(boot())().then(() => {
      served = true
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(served).toBe(false)

    answer()
    await request
    expect(mocks.log.info).toHaveBeenCalledWith(
      { env: 'development' },
      'web ready',
    )
  })

  it('lets no held request through before a failed check exits', async () => {
    const order: string[] = []
    exit.mockImplementation((() => {
      order.push('exit')
    }) as never)
    mocks.assertRlsBound.mockRejectedValue(new EnvError('wrong role'))

    await requestHook(boot())().then(() => order.push('request'))

    expect(order).toEqual(['exit', 'request'])
  })

  it('closes both check pools once the check passes', async () => {
    boot()

    await vi.waitFor(() => expect(mocks.log.info).toHaveBeenCalled())
    expect(mocks.pools.map((p) => p.url)).toEqual([appUrl, platformUrl])
    for (const pool of mocks.pools) expect(pool.end).toHaveBeenCalledOnce()
  })

  it.each(['app', 'platform'])(
    'refuses to boot when the %s role can bypass RLS',
    async (role) => {
      const refused = new EnvError(
        `${role} database connection uses role gront_lys_owner`,
      )
      mocks.assertRlsBound.mockImplementation(async (_pool, label) => {
        if (label === role) throw refused
      })

      boot()

      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1))
      expect(mocks.log.fatal).toHaveBeenCalledWith(
        { err: refused },
        'database roles check failed, refusing to boot',
      )
      expect(mocks.sentry.captureException).toHaveBeenCalledWith(refused)
      expect(mocks.sentry.flush).toHaveBeenCalled()
      expect(mocks.log.info).not.toHaveBeenCalled()
      for (const pool of mocks.pools) expect(pool.end).toHaveBeenCalledOnce()
    },
  )

  it('refuses to boot when a database never answers, without checking roles', async () => {
    mocks.verifyConnection.mockRejectedValue(new Error('connection timeout'))

    boot()

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1))
    expect(mocks.assertRlsBound).not.toHaveBeenCalled()
    for (const pool of mocks.pools) expect(pool.end).toHaveBeenCalledOnce()
  })

  it('throws on a missing or short auth secret at boot, before opening any database connection', () => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'short')

    expect(boot).toThrow(/BETTER_AUTH_SECRET/)
    expect(mocks.pools).toEqual([])
  })

  it('adds the security headers to every response, keeping a header the route set itself', () => {
    const onResponse = responseHook(boot())
    const page = new Response('ok')
    onResponse(page)
    expect(page.headers.get('content-security-policy')).toContain(
      "frame-ancestors 'none'",
    )
    expect(page.headers.get('x-content-type-options')).toBe('nosniff')
    expect(page.headers.get('strict-transport-security')).toBeNull()

    const reset = new Response('ok', {
      headers: { 'referrer-policy': 'no-referrer' },
    })
    onResponse(reset)
    expect(reset.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('throws on a bad env before opening any database connection', () => {
    vi.stubEnv('DATABASE_URL_PLATFORM', appUrl)

    expect(boot).toThrow(EnvError)
    expect(mocks.pools).toEqual([])
  })
})
