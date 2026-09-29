import { describe, expect, it } from 'vitest'
import { err, ok } from '../src/result.ts'

describe('ok', () => {
  it('wraps a value in a success result', () => {
    expect(ok({ id: 'x' })).toEqual({ ok: true, value: { id: 'x' } })
  })

  it('carries undefined as the value when called with nothing', () => {
    const result = ok()

    expect(result).toEqual({ ok: true, value: undefined })
    expect('value' in result).toBe(true)
  })
})

describe('err', () => {
  it('wraps an error code in a failure result with no value', () => {
    const result = err('not_found')

    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect('value' in result).toBe(false)
  })
})
