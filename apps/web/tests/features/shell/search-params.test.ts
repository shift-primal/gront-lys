import { defaultParseSearch } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { stringifySearch } from '../../../src/features/shell/search-params'

// Spec 0018, AC-14: a list in the URL is the same param repeated.
describe('stringifySearch', () => {
  it('repeats a param for each value of a list, which the parser reads back', () => {
    const text = stringifySearch({
      status: 'all',
      severity: ['high', 'critical'],
    })
    expect(text).toBe('?status=all&severity=high&severity=critical')
    expect(defaultParseSearch(text)).toEqual({
      status: 'all',
      severity: ['high', 'critical'],
    })
  })

  it('writes a one value list as the value, and leaves out an empty list', () => {
    expect(stringifySearch({ severity: ['_none'] })).toBe('?severity=_none')
    expect(stringifySearch({ severity: [], status: undefined })).toBe('')
  })

  it('keeps TanStack form for everything else', () => {
    expect(stringifySearch({ sok: 'Kari', side: 2 })).toBe('?sok=Kari&side=2')
    expect(stringifySearch({})).toBe('')
  })
})
