import { createFileRoute } from '@tanstack/react-router'
import { allowedAuthPaths } from '#/features/auth/auth'
import { serverContext } from '#/features/auth/server'

const basePath = '/api/auth'

// Only the four endpoints the app uses reach Better Auth; every other path answers 404, so
// list-sessions, get-session, update-user and the rest are not there at all (spec 0006, AC-17).
async function handle({ request }: { request: Request }): Promise<Response> {
  const path = new URL(request.url).pathname.slice(basePath.length)
  if (request.method !== 'POST' || !allowedAuthPaths.includes(path)) {
    return new Response(null, { status: 404 })
  }
  return serverContext().auth.handler(request)
}

export const Route = createFileRoute('/api/auth/$')({
  server: { handlers: { GET: handle, POST: handle } },
})
