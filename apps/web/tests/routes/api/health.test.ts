import { describe, expect, it } from 'vitest'
import { Route } from '../../../src/routes/api/health.ts'

type Handler = () => Response | Promise<Response>

function getHandler(): Handler {
  const options = Route.options as unknown as {
    server: { handlers: { GET: Handler } }
  }
  return options.server.handlers.GET
}

describe('GET /api/health', () => {
  it('answers 200 with status ok', async () => {
    const response = await getHandler()()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('is never cached, so Coolify and uptime checks see the live process', async () => {
    const response = await getHandler()()

    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
