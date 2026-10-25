import { createCsrfMiddleware, createServerOnlyFn } from '@tanstack/react-start'
import { publicEnv } from './public-env'

// The public origin (APP_URL), read at runtime. Compared against this rather than the request's
// own URL, which behind Railway's proxy need not carry the scheme and host the browser used.
const appOrigin = createServerOnlyFn(() => new URL(publicEnv().APP_URL).origin)

// A server function call must come from the app's own pages: a browser says so with
// `Sec-Fetch-Site: same-origin`, an older one with an `Origin` equal to APP_URL, and a request
// with neither is refused with 403. Better Auth checks its own routes, the printouts check
// `Origin` themselves (spec 0036) and Mailjet's webhook has no browser, so server routes and
// pages pass through untouched.
export const csrfMiddleware = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === 'serverFn',
  origin: (origin) => origin === appOrigin(),
})
