import { m } from '@gront-lys/i18n/messages'
import { House } from '@gront-lys/ui/icons'

// The one navigation list. It holds only routes that exist, so no item leads to a dead page,
// and never /styleguide (spec 0005, AC-4). A new page adds its entry here in the same change.
export const navItems = [
  { to: '/', label: () => m.nav_home(), icon: House },
] as const

export type NavItem = (typeof navItems)[number]
