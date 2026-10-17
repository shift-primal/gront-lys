import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route } from '../../../src/routes/api/health.ts'

type Handler = () => Response | Promise<Response>

function getHandler(): Handler {
  const options = Route.options as unknown as {
    server: { handlers: { GET: Handler } }
  }
  return options.server.handlers.GET
}

describe('GET /api/health', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('answers 200 with status ok', async () => {
    const response = await getHandler()()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('names the deployed commit on Railway, for the staging smoke run', async () => {
    vi.stubEnv('RAILWAY_GIT_COMMIT_SHA', 'abc123')
    const response = await getHandler()()

    expect(await response.json()).toEqual({ status: 'ok', commit: 'abc123' })
  })

  it('is never cached, so Coolify and uptime checks see the live process', async () => {
    const response = await getHandler()()

    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
