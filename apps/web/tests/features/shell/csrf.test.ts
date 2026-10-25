import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { csrfMiddleware } from '../../../src/features/shell/csrf'
import { startInstance } from '../../../src/start'

// The public origin differs from the request's own URL on purpose: behind the proxy the server
// may see another scheme or host than the browser used, and APP_URL is the one that counts.
const appUrl = 'https://grontlys.example'
const serverFnUrl = 'http://internal:3000/_serverFn/abc123'

type Handler = 'serverFn' | 'router'

async function run(handlerType: Handler, url: string, headers: HeadersInit) {
  const next = vi.fn(async () => ({ response: new Response('ok') }))
  const server = csrfMiddleware.options.server as unknown as (ctx: {
    request: Request
    handlerType: Handler
    next: typeof next
  }) => Promise<{ response: Response } | Response>
  const result = await server({
    request: new Request(url, { method: 'POST', headers }),
    handlerType,
    next,
  })
  return { passed: next.mock.calls.length === 1, result }
}

beforeEach(() => {
  vi.stubEnv('APP_ENV', 'development')
  vi.stubEnv('APP_URL', appUrl)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('csrfMiddleware on a server function call', () => {
  it('lets a call from the app’s own page through', async () => {
    expect(
      (await run('serverFn', serverFnUrl, { 'sec-fetch-site': 'same-origin' }))
        .passed,
    ).toBe(true)
  })

  it('refuses a call from another site, or from a sibling subdomain, with 403', async () => {
    for (const site of ['cross-site', 'same-site', 'none']) {
      const { passed, result } = await run('serverFn', serverFnUrl, {
        'sec-fetch-site': site,
        origin: appUrl,
      })
      expect(passed).toBe(false)
      expect((result as Response).status).toBe(403)
    }
  })

  it('falls back to Origin, matched against APP_URL rather than the request URL', async () => {
    expect(
      (await run('serverFn', serverFnUrl, { origin: appUrl })).passed,
    ).toBe(true)
    expect(
      (await run('serverFn', serverFnUrl, { origin: 'http://internal:3000' }))
        .passed,
    ).toBe(false)
    expect(
      (await run('serverFn', serverFnUrl, { origin: 'https://evil.example' }))
        .passed,
    ).toBe(false)
  })

  it('refuses a call that carries none of Sec-Fetch-Site, Origin or Referer', async () => {
    const { passed, result } = await run('serverFn', serverFnUrl, {})
    expect(passed).toBe(false)
    expect((result as Response).status).toBe(403)
  })
})

describe('csrfMiddleware on pages and server routes', () => {
  it('leaves them alone: the printouts check Origin themselves, and Mailjet’s webhook has no browser', async () => {
    for (const url of [
      'http://internal:3000/api/email/events',
      'http://internal:3000/api/auth/sign-in/email',
      'http://internal:3000/s/nord/utskrift/arsplan',
    ]) {
      expect(
        (await run('router', url, { 'sec-fetch-site': 'cross-site' })).passed,
      ).toBe(true)
      expect((await run('router', url, {})).passed).toBe(true)
    }
  })
})

describe('start', () => {
  it('runs csrfMiddleware on every request, so TanStack Start’s default is not lost', async () => {
    const options = await startInstance.getOptions()
    expect(options.requestMiddleware).toContain(csrfMiddleware)
  })
})
