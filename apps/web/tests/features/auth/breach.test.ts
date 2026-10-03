import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { checkBreached } from '../../../src/features/auth/breach.ts'

const password = 'passord-for-utvikling'
const hash = createHash('sha1').update(password).digest('hex').toUpperCase()

function answering(body: string, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  const fake = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    return new Response(body, { status })
  }) as typeof fetch
  return { fake, calls }
}

describe('checkBreached (spec 0006, AC-8)', () => {
  it('sends only the first 5 hex characters, asks for padding, and finds a listed suffix', async () => {
    const { fake, calls } = answering(
      `0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:42\r\n`,
    )
    expect(await checkBreached(password, { fetch: fake })).toBe('breached')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(
      `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
    )
    expect(calls[0]?.url).not.toContain(hash.slice(5))
    expect(new Headers(calls[0]?.init?.headers).get('Add-Padding')).toBe('true')
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('treats a padding row (count 0) and a missing suffix as clean', async () => {
    expect(
      await checkBreached(password, {
        fetch: answering(`${hash.slice(5)}:0\r\n`).fake,
      }),
    ).toBe('clean')
    expect(
      await checkBreached(password, { fetch: answering('ABC:3\r\n').fake }),
    ).toBe('clean')
  })

  it('answers unknown on an error status, a network failure, or no answer in time', async () => {
    expect(
      await checkBreached(password, { fetch: answering('', 503).fake }),
    ).toBe('unknown')
    const failing = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await checkBreached(password, { fetch: failing })).toBe('unknown')
    const hanging = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        )
      })) as typeof fetch
    expect(
      await checkBreached(password, { fetch: hanging, timeoutMs: 20 }),
    ).toBe('unknown')
  })
})
