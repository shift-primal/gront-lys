import { describe, expect, it, vi } from 'vitest'

const emailEvents = vi.hoisted(() => ({ secret: undefined }))
vi.mock('../../../../src/features/auth/server.ts', () => ({
  serverContext: () => ({ emailEvents }),
}))

const { Route } = await import('../../../../src/routes/api/email/events.ts')

type Handler = (ctx: { request: Request }) => Promise<Response>

describe('/api/email/events route (spec 0009, AC-7)', () => {
  it('takes POST only, with the context deps, and is not there without the secret', async () => {
    const { handlers } = (
      Route.options as unknown as {
        server: { handlers: Record<string, Handler> }
      }
    ).server
    expect(Object.keys(handlers)).toEqual(['POST'])

    const response = await handlers.POST?.({
      request: new Request('http://localhost:3000/api/email/events', {
        method: 'POST',
        body: '[]',
      }),
    })
    expect(response?.status).toBe(404)
  })
})
