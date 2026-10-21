import { describe, expect, it } from 'vitest'
import { scrubDeep, scrubText } from '../src/scrub.ts'
import { scrubSentry } from '../src/sentry.ts'

describe('scrubText (spec 0006)', () => {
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
    [
      'Failed query: select $1\nparams: 12345678901,Ola\n    at query (db.js:1:1)',
      'Failed query: select $1\nparams: [redacted]\n    at query (db.js:1:1)',
    ],
    [
      'Failed query: select $1\nparams: line one\nline two\ncaused by: error',
      'Failed query: select $1\nparams: [redacted]\ncaused by: error',
    ],
    [
      'Failed query: select $1\nparams: Ola',
      'Failed query: select $1\nparams: [redacted]',
    ],
    ['no url here', 'no url here'],
  ])('turns %s into %s', (input, output) => {
    expect(scrubText(input)).toBe(output)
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

  it('redacts secret fields at any depth, and survives a cycle (issue 164)', () => {
    const loop: Record<string, unknown> = { name: 'loop' }
    loop.self = loop
    const shared = { id: 'same' }
    expect(
      scrubDeep({
        a: { b: { c: { newPassword: 'x', sessionToken: 'y', id: 1 } } },
        headers: { Authorization: 'Bearer z', Cookie: 'c=1' },
        secret: undefined,
        loop,
        twice: [shared, shared],
      }),
    ).toEqual({
      a: {
        b: {
          c: { newPassword: '[redacted]', sessionToken: '[redacted]', id: 1 },
        },
      },
      headers: { Authorization: '[redacted]', Cookie: '[redacted]' },
      secret: undefined,
      loop: { name: 'loop', self: '[circular]' },
      twice: [{ id: 'same' }, { id: 'same' }],
    })
  })

  it('scrubs a Sentry event and breadcrumb', () => {
    expect(
      scrubSentry({
        request: { url: 'https://app.no/tilbakestill-passord?token=t' },
        transaction: '/tilbakestill-passord?token=t',
        exception: {
          values: [{ value: 'Failed query: select $1\nparams: 12345678901' }],
        },
      }),
    ).toEqual({
      request: { url: 'https://app.no/tilbakestill-passord?token=[redacted]' },
      transaction: '/tilbakestill-passord?token=[redacted]',
      exception: {
        values: [{ value: 'Failed query: select $1\nparams: [redacted]' }],
      },
    })
  })
})
