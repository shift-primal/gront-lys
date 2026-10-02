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
export const navItems = [
  { to: '/', label: () => m.nav_home(), icon: House, roles: leaders },
] as const

export type NavItem = (typeof navItems)[number]

export function navFor(role: MemberRole): readonly NavItem[] {
  return navItems.filter((item) => item.roles.includes(role))
}

// There is no sign in yet (#7), so the shell shows the faglig leder's menu. The session's role replaces this.
export const shellRole: MemberRole = 'faglig_leder'

// The title the phone top bar shows: the current nav item, else the app name.
export function navTitle(pathname: string): string {
  return navItems.find((item) => item.to === pathname)?.label() ?? m.app_name()
}
