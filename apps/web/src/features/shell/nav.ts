import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { House } from '@gront-lys/ui/icons'

const leaders: readonly MemberRole[] = ['faglig_leder', 'deputy_lead']

// The one navigation list, in the order of the design. It holds only routes that exist, so no item leads to a dead
// page, and never /styleguide (spec 0005, AC-4). A new page adds its entry here in the same change, with the roles
// that see it:
//
//   Faglig leder:        Oversikt, Innboks, Årsplan, Lærere, Avvik og oppfølging, Rutiner, Rapporter og arkiv
//   Faglig medansvarlig: Oversikt, Innboks, Årsplan, Lærere, Avvik og oppfølging, Rutiner
//   Trafikklærer:        Innboks, Meld avvik, Min side
//   Kontor:              Innboks, Meld avvik, Rutiner
//
// School pages live under /s/<slug>/ (spec 0006), so each item is a route path with `$schoolSlug`.
export const navItems = [
  {
    to: '/s/$schoolSlug',
    label: () => m.nav_home(),
    icon: House,
    roles: leaders,
  },
] as const

export type NavItem = (typeof navItems)[number]

// The signed in member's role in the open school decides the menu (spec 0006, AC-13).
export function navFor(role: MemberRole): readonly NavItem[] {
  return navItems.filter((item) => item.roles.includes(role))
}

export function navHref(item: NavItem, schoolSlug: string): string {
  return item.to.replace('$schoolSlug', schoolSlug)
}

// The title the phone top bar shows: the current nav item, else the app name.
export function navTitle(pathname: string, schoolSlug?: string): string {
  const path = pathname.replace(/\/$/, '')
  const item = schoolSlug
    ? navItems.find((i) => navHref(i, schoolSlug) === path)
    : undefined
  return item?.label() ?? m.app_name()
}
