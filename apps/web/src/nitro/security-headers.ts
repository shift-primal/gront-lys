// Spec 0001's response headers. Pages get the Content Security Policy with a fresh nonce from
// `features/shell/csp.ts`; every other response (server functions, API routes, files) gets the
// same policy here without one, so no inline script runs anywhere.
const always: Readonly<Record<string, string>> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

// The origin Sentry's browser SDK posts to, read from the DSN; none when it is unset or malformed.
export function sentryOrigin(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined
  try {
    return new URL(dsn).origin
  } catch {
    return undefined
  }
}

// Scripts and style tags run only from our own origin or with this request's nonce. Style
// attributes stay allowed: the UI kit passes dynamic values as CSS custom properties
// (`style={{ '--share': … }}`), and an attribute can neither run code nor read the page.
export function contentSecurityPolicy(options: {
  readonly nonce?: string
  readonly sentryDsn?: string
}): string {
  const nonce = options.nonce ? ` 'nonce-${options.nonce}'` : ''
  const sentry = sentryOrigin(options.sentryDsn)
  return [
    "default-src 'self'",
    `script-src 'self'${nonce}`,
    `style-src 'self'${nonce}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${sentry ? ` ${sentry}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

// HSTS only when the app is served over https: a browser would refuse plain http on localhost.
export function securityHeaders(
  appUrl: string,
  sentryDsn?: string,
): Readonly<Record<string, string>> {
  const headers = {
    ...always,
    'Content-Security-Policy': contentSecurityPolicy({ sentryDsn }),
  }
  return new URL(appUrl).protocol === 'https:'
    ? { ...headers, 'Strict-Transport-Security': 'max-age=31536000' }
    : headers
}

// Adds each header the response does not set itself, so a page's nonce policy and a route's own
// stricter value (the reset page's `Referrer-Policy: no-referrer`) win.
export function applySecurityHeaders(
  headers: Headers,
  wanted: Readonly<Record<string, string>>,
): void {
  for (const [name, value] of Object.entries(wanted)) {
    if (!headers.has(name)) headers.set(name, value)
  }
}
