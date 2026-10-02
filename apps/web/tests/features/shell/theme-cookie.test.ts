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

  it('ignores a value that only looks like a theme, so a tampered cookie falls back to the device', () => {
    expect(parseTheme('Dark')).toBeUndefined()
    expect(parseTheme(' dark')).toBeUndefined()
    expect(parseTheme('dark; Path=/')).toBeUndefined()
    expect(parseTheme('<script>')).toBeUndefined()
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

  it('deletes with the same Path and Secure in production, so the browser drops the right cookie', () => {
    expect(themeCookie('system', true)).toBe(
      'theme=; Path=/; SameSite=Lax; Max-Age=0; Secure',
    )
  })

  it.each(['light', 'dark'] as const)(
    'writes a %s value that parseTheme reads back',
    (theme) => {
      const value = /^theme=([^;]*);/.exec(themeCookie(theme, false))?.[1]
      expect(parseTheme(value)).toBe(theme)
    },
  )

  it('writes an empty value for system, which parseTheme reads as no choice', () => {
    const value = /^theme=([^;]*);/.exec(themeCookie('system', false))?.[1]
    expect(parseTheme(value)).toBeUndefined()
  })
})
