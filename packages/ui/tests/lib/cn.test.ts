import { describe, expect, it } from 'vitest'
import { cn } from '../../src/lib/cn'

function classes(value: string) {
  return value.split(' ').sort()
}

describe('cn', () => {
  it('lets a later class win over the same utility, so a caller can override a default', () => {
    expect(cn('p-6', 'p-4')).toBe('p-4')
    expect(cn('text-text', 'text-danger')).toBe('text-danger')
  })

  it('keeps a token colour and a type size together, as Badge and InlineStatus need', () => {
    expect(classes(cn('text-sm', 'text-text'))).toEqual([
      'text-sm',
      'text-text',
    ])
    expect(classes(cn('text-base', 'text-text-muted'))).toEqual([
      'text-base',
      'text-text-muted',
    ])
  })

  it('treats the shell sizes text-nav and text-topbar as sizes, not colours', () => {
    expect(classes(cn('text-nav', 'text-text-muted'))).toEqual([
      'text-nav',
      'text-text-muted',
    ])
    expect(cn('text-base', 'text-topbar')).toBe('text-topbar')
  })

  it('keeps a border width and a token border colour together', () => {
    expect(classes(cn('border', 'border-ok'))).toEqual(['border', 'border-ok'])
  })

  it('keeps a token background and a token text colour together', () => {
    expect(classes(cn('bg-danger-bg', 'text-danger'))).toEqual([
      'bg-danger-bg',
      'text-danger',
    ])
  })

  it('merges only within the same breakpoint', () => {
    expect(classes(cn('text-2xl', 'md:text-3xl'))).toEqual([
      'md:text-3xl',
      'text-2xl',
    ])
  })

  it('skips false, undefined and empty values, as Icon passes for sizes it does not use', () => {
    expect(cn('shrink-0', false, undefined, '', 'size-5')).toBe(
      'shrink-0 size-5',
    )
  })

  it('returns an empty string when given nothing', () => {
    expect(cn()).toBe('')
  })
})
