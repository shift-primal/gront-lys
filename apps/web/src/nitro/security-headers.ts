// Spec 0001's response headers, minus the script and style rules of a strict Content Security
// Policy: TanStack Start's server render inlines its hydration script, which needs nonces first.
// What is here already stops framing (clickjacking), plugins and form posts to other origins.
const always: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

// HSTS only when the app is served over https: a browser would refuse plain http on localhost.
export function securityHeaders(
  appUrl: string,
): Readonly<Record<string, string>> {
  return new URL(appUrl).protocol === 'https:'
    ? { ...always, 'Strict-Transport-Security': 'max-age=31536000' }
    : always
}

// Adds each header the response does not set itself, so a route's own stricter value (the reset
// page's `Referrer-Policy: no-referrer`) wins.
export function applySecurityHeaders(
  headers: Headers,
  wanted: Readonly<Record<string, string>>,
): void {
  for (const [name, value] of Object.entries(wanted)) {
    if (!headers.has(name)) headers.set(name, value)
  }
}
