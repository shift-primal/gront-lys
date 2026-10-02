import { describe, expect, it } from 'vitest'
import {
  parseTheme,
  themeCookie,
} from '../../../src/features/shell/theme-cookie'

describe('parseTheme', () => {
  it('accepts light and dark only', () => {
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme('system')).toBeUndefined()
    expect(parseTheme('')).toBeUndefined()
    expect(parseTheme(undefined)).toBeUndefined()
  })
})

describe('themeCookie', () => {
  it('keeps a chosen theme for one year, for the whole site', () => {
    expect(themeCookie('dark', false)).toBe(
      'theme=dark; Path=/; SameSite=Lax; Max-Age=31536000',
    )
  })

  it('adds Secure in production', () => {
    expect(themeCookie('light', true)).toBe(
      'theme=light; Path=/; SameSite=Lax; Max-Age=31536000; Secure',
    )
  })

  it('deletes the cookie when the choice is system', () => {
    expect(themeCookie('system', false)).toBe(
      'theme=; Path=/; SameSite=Lax; Max-Age=0',
    )
  })
})
