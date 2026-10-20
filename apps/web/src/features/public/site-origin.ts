import { createIsomorphicFn } from '@tanstack/react-start'

// The public origin for absolute links (canonical, social card, sitemap): `APP_URL` on the
// server, the page's own origin in the browser, which is the same once deployed (spec 0027).
export const siteOrigin = createIsomorphicFn()
  .server(
    (): string =>
      new URL(process.env.APP_URL ?? 'http://localhost:3000').origin,
  )
  .client((): string => window.location.origin)
