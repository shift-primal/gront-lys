import { describe, expect, it } from 'vitest'
import { scrubDeep, scrubTokens } from '../src/scrub.ts'
import { scrubSentry } from '../src/sentry.ts'

describe('scrubTokens (spec 0006)', () => {
  it.each([
    [
      '/tilbakestill-passord?token=abc',
      '/tilbakestill-passord?token=[redacted]',
    ],
    ['/x?a=1&token=abc&b=2', '/x?a=1&token=[redacted]&b=2'],
    ['/x?TOKEN=abc#top', '/x?TOKEN=[redacted]#top'],
    ['/x?mytoken=abc', '/x?mytoken=abc'],
    [
      'https://app.no/invitasjon#t=AbC_d-1',
      'https://app.no/invitasjon#t=[redacted]',
    ],
    ['/x#top', '/x#top'],
    ['no url here', 'no url here'],
  ])('turns %s into %s', (input, output) => {
    expect(scrubTokens(input)).toBe(output)
  })

  it('scrubs strings deep in objects and arrays, and leaves other values alone', () => {
    const when = new Date(0)
    expect(
      scrubDeep({ a: ['/r?token=1'], b: { c: '/r?token=2' }, n: 3, when }),
    ).toEqual({
      a: ['/r?token=[redacted]'],
      b: { c: '/r?token=[redacted]' },
      n: 3,
      when,
    })
  })

  it('scrubs a Sentry event and breadcrumb', () => {
    expect(
      scrubSentry({
        request: { url: 'https://app.no/tilbakestill-passord?token=t' },
        transaction: '/tilbakestill-passord?token=t',
      }),
    ).toEqual({
      request: { url: 'https://app.no/tilbakestill-passord?token=[redacted]' },
      transaction: '/tilbakestill-passord?token=[redacted]',
    })
  })
})
