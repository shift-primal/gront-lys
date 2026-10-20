import { describe, expect, it } from 'vitest'
import {
  applySecurityHeaders,
  contentSecurityPolicy,
  securityHeaders,
  sentryOrigin,
} from '../../src/nitro/security-headers.ts'

const directive = (policy: string, name: string) =>
  policy.split('; ').find((part) => part.startsWith(`${name} `))

describe('securityHeaders (spec 0001)', () => {
  it('sends HSTS only over https', () => {
    expect(
      securityHeaders('https://grontlys.example.no')[
        'Strict-Transport-Security'
      ],
    ).toBe('max-age=31536000')
    expect(
      securityHeaders('http://localhost:3000')['Strict-Transport-Security'],
    ).toBeUndefined()
  })

  it('forbids framing in every environment', () => {
    const headers = securityHeaders('http://localhost:3000')
    expect(headers['Content-Security-Policy']).toContain(
      "frame-ancestors 'none'",
    )
    expect(headers['X-Frame-Options']).toBe('DENY')
  })

  it('lets no inline script or style tag run on a response without a nonce', () => {
    const policy = securityHeaders(
      'http://localhost:3000',
      'https://key@o1.ingest.de.sentry.io/2',
    )['Content-Security-Policy']
    expect(directive(policy ?? '', 'script-src')).toBe("script-src 'self'")
    expect(directive(policy ?? '', 'style-src')).toBe("style-src 'self'")
    expect(directive(policy ?? '', 'connect-src')).toBe(
      "connect-src 'self' https://o1.ingest.de.sentry.io",
    )
  })

  it('never overrides a header the response already carries', () => {
    const headers = new Headers({ 'Referrer-Policy': 'no-referrer' })
    applySecurityHeaders(headers, securityHeaders('http://localhost:3000'))
    expect(headers.get('referrer-policy')).toBe('no-referrer')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
  })
})

describe('contentSecurityPolicy (spec 0001, #127)', () => {
  it('allows scripts and style tags from our origin and with the nonce, never unsafe-inline', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc123==' })
    expect(directive(policy, 'script-src')).toBe(
      "script-src 'self' 'nonce-abc123=='",
    )
    expect(directive(policy, 'style-src')).toBe(
      "style-src 'self' 'nonce-abc123=='",
    )
    expect(directive(policy, 'default-src')).toBe("default-src 'self'")
    expect(policy).not.toMatch(/(?:script|style)-src [^;]*'unsafe-inline'/)
    expect(policy).not.toContain('unsafe-eval')
  })

  it('allows inline style attributes only, for the custom property pattern', () => {
    expect(directive(contentSecurityPolicy({}), 'style-src-attr')).toBe(
      "style-src-attr 'unsafe-inline'",
    )
  })

  it('keeps the frame, base, form and plugin rules', () => {
    const policy = contentSecurityPolicy({ nonce: 'n' })
    expect(policy).toContain("frame-ancestors 'none'")
    expect(policy).toContain("base-uri 'self'")
    expect(policy).toContain("form-action 'self'")
    expect(policy).toContain("object-src 'none'")
  })

  it('lets the browser reach Sentry only when a DSN is set', () => {
    expect(directive(contentSecurityPolicy({}), 'connect-src')).toBe(
      "connect-src 'self'",
    )
    expect(
      directive(
        contentSecurityPolicy({
          sentryDsn: 'https://public@o4.ingest.de.sentry.io/123',
        }),
        'connect-src',
      ),
    ).toBe("connect-src 'self' https://o4.ingest.de.sentry.io")
  })
})

describe('sentryOrigin', () => {
  it('reads the ingest origin from a DSN, dropping the key and project', () => {
    expect(sentryOrigin('https://public@o4.ingest.de.sentry.io/123')).toBe(
      'https://o4.ingest.de.sentry.io',
    )
  })

  it('gives none for an unset, empty or malformed DSN', () => {
    expect(sentryOrigin(undefined)).toBeUndefined()
    expect(sentryOrigin('')).toBeUndefined()
    expect(sentryOrigin('not a url')).toBeUndefined()
  })
})
