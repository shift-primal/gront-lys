import { describe, expect, it } from 'vitest'
import {
  applySecurityHeaders,
  securityHeaders,
} from '../../src/nitro/security-headers.ts'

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

  it('never overrides a header the response already carries', () => {
    const headers = new Headers({ 'Referrer-Policy': 'no-referrer' })
    applySecurityHeaders(headers, securityHeaders('http://localhost:3000'))
    expect(headers.get('referrer-policy')).toBe('no-referrer')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
  })
})
