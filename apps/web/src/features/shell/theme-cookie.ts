// The one cookie the app sets (spec 0005, AC-3): no personal data, only light or dark.
// With no cookie the page follows the device setting through CSS.
export const THEME_COOKIE = 'theme'

export type Theme = 'light' | 'dark'
export type ThemeChoice = Theme | 'system'

export function parseTheme(value: string | undefined): Theme | undefined {
  return value === 'light' || value === 'dark' ? value : undefined
}

// The cookie string for a choice. System deletes the cookie.
export function themeCookie(choice: ThemeChoice, secure: boolean): string {
  const base = `${THEME_COOKIE}=${choice === 'system' ? '' : choice}; Path=/; SameSite=Lax`
  const age = choice === 'system' ? 0 : 60 * 60 * 24 * 365
  return `${base}; Max-Age=${age}${secure ? '; Secure' : ''}`
}
