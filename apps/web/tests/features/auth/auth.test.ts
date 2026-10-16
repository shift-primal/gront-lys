import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// `requestFacts` reads CLIENT_IP_HEADER once per module, so each case loads a fresh copy.
async function factsWith(
  clientIpHeader: string | undefined,
  headers: Record<string, string>,
) {
  if (clientIpHeader) vi.stubEnv('CLIENT_IP_HEADER', clientIpHeader)
  const { requestFacts } = await import('../../../src/features/auth/auth.ts')
  return requestFacts(new Headers(headers), undefined)
}

const both = {
  'x-real-ip': '104.16.0.1',
  'cf-connecting-ip': '203.0.113.7',
}

describe('requestFacts (spec 0012, AC-25)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllEnvs()
    vi.stubEnv('CLIENT_IP_HEADER', undefined)
  })
  afterEach(() => vi.unstubAllEnvs())

  it("reads Railway's x-real-ip by default and ignores cf-connecting-ip", async () => {
    expect((await factsWith(undefined, both)).ipAddress).toBe('104.16.0.1')
  })

  it('reads cf-connecting-ip behind Cloudflare and ignores x-real-ip', async () => {
    expect((await factsWith('cf-connecting-ip', both)).ipAddress).toBe(
      '203.0.113.7',
    )
  })

  it('never trusts x-forwarded-for, whichever header is set', async () => {
    const spoofed = { 'x-forwarded-for': '198.51.100.9' }
    expect((await factsWith(undefined, spoofed)).ipAddress).not.toBe(
      '198.51.100.9',
    )
    vi.resetModules()
    expect((await factsWith('cf-connecting-ip', spoofed)).ipAddress).not.toBe(
      '198.51.100.9',
    )
  })
})
