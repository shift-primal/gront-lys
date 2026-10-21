import {
  createIsomorphicFn,
  createMiddleware,
  getGlobalStartContext,
} from '@tanstack/react-start'
import { contentSecurityPolicy } from '#/nitro/security-headers'
import { publicEnv } from './public-env'

// 16 random bytes, fresh for every page, so a script injected into the page cannot know it.
function newNonce(): string {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  )
}

// Every page render gets its own nonce: the router puts it on TanStack Start's inline hydration
// scripts and style tags, and the page carries the policy that allows only those (spec 0001).
// Server routes, redirects and server functions keep the Nitro plugin's policy with no nonce.
export const cspMiddleware = createMiddleware().server(
  async ({ handlerType, next }) => {
    if (handlerType !== 'router') return next()
    const cspNonce = newNonce()
    const result = await next({ context: { cspNonce } })
    const type = result.response.headers.get('content-type') ?? ''
    if (!type.startsWith('text/html')) return result
    result.response.headers.set(
      'Content-Security-Policy',
      contentSecurityPolicy({
        nonce: cspNonce,
        sentryDsn: publicEnv().SENTRY_DSN,
      }),
    )
    return result
  },
)

// The router reads it once per request on the server; the browser reads it back from the
// `csp-nonce` meta tag the router renders. A router built outside a page render (a redirect
// thrown before the middleware ran) renders no page, so it needs none.
export const getCspNonce = createIsomorphicFn()
  .server((): string | undefined => {
    try {
      const context = getGlobalStartContext() as
        | { cspNonce?: string }
        | undefined
      return context?.cspNonce
    } catch {
      return undefined
    }
  })
  .client((): string | undefined => undefined)
