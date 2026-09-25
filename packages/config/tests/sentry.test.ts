import { describe, expect, it } from 'vitest'
import { sentryDataCollection } from '../src/sentry.ts'

function leaves(value: unknown, path = ''): [string, unknown][] {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) =>
      leaves(child, path ? `${path}.${key}` : key),
    )
  }
  return [[path, value]]
}

describe('sentryDataCollection', () => {
  it('turns off every kind of data collection, so only stack traces leave the app', () => {
    const collecting = leaves(sentryDataCollection).filter(
      ([, value]) =>
        !(value === false || (Array.isArray(value) && value.length === 0)),
    )

    expect(collecting).toEqual([])
  })

  it('covers the settings that would carry personal data', () => {
    expect(sentryDataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    })
  })
})
