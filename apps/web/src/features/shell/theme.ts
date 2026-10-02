import { createIsomorphicFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { parseTheme, THEME_COOKIE, type Theme } from './theme-cookie'

function readBrowserCookie(name: string): string | undefined {
  for (const part of document.cookie.split('; ')) {
    const [key, ...rest] = part.split('=')
    if (key === name) return rest.join('=')
  }
  return undefined
}

// Not a server function: no network round trip on client navigation (spec 0005).
export const getTheme = createIsomorphicFn()
  .server((): Theme | undefined => parseTheme(getCookie(THEME_COOKIE)))
  .client((): Theme | undefined => parseTheme(readBrowserCookie(THEME_COOKIE)))
