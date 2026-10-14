import { describe, expect, it } from 'vitest'
import {
  parseClientConfig,
  serializeClientConfig,
} from '#/features/shell/client-config'

describe('client config script tag (spec 0012, AC-9)', () => {
  it('round trips the DSN, environment and release', () => {
    const config = {
      sentryDsn: 'https://key@o1.ingest.de.sentry.io/2',
      environment: 'staging',
      release: 'abc123',
    }
    expect(parseClientConfig(serializeClientConfig(config))).toEqual(config)
  })

  it('cannot close the script tag it sits in', () => {
    const text = serializeClientConfig({
      environment: '</script><script>alert(1)</script>',
    })
    expect(text).not.toMatch(/[<>&]/)
    expect(parseClientConfig(text).environment).toBe(
      '</script><script>alert(1)</script>',
    )
  })

  it.each([
    ['no tag', undefined],
    ['broken JSON', '{'],
    ['a value that is no object', '"x"'],
  ])('falls back to development with no DSN for %s', (_case, text) => {
    expect(parseClientConfig(text)).toEqual({ environment: 'development' })
  })

  it('drops fields of the wrong type', () => {
    expect(
      parseClientConfig('{"sentryDsn":1,"environment":"production"}'),
    ).toEqual({
      environment: 'production',
    })
  })
})
