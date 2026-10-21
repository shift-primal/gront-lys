import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import {
  Calendar,
  CalendarRange,
  ClipboardList,
  Eye,
  Flag,
  GraduationCap,
  History,
  IdCard,
  Inbox,
  ListChecks,
  Plus,
  School,
  Users,
} from '@gront-lys/ui/icons'

const everyone: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
  'office',
]
const leaderOnly: readonly MemberRole[] = ['faglig_leder']
// Office is never on a hospitering, so never sees one (spec 0026, AC-10).
const staff: readonly MemberRole[] = ['faglig_leder', 'deputy_lead', 'teacher']
const ownCard: readonly MemberRole[] = ['deputy_lead', 'teacher']

// The one navigation list, in the order of the design. It holds only routes that exist, so no item leads to a dead
// page, and never /styleguide (spec 0005, AC-4). A new page adds its entry here in the same change, with the roles
// that see it:
//
//   Faglig leder:        Oversikt, Innboks, Personer, Skolen, Årsplan, Lærere, Avvik og oppfølging, Rutiner, Rapporter og arkiv, Logg
//   Faglig medansvarlig: Oversikt, Innboks, Årsplan, Mitt lærerkort, Avvik og oppfølging, Rutiner
//   Trafikklærer:        Innboks, Meld avvik, Mitt lærerkort, Min side
//   Kontor:              Innboks, Meld avvik, Rutiner
//
// School pages live under /s/<slug>/ (spec 0006), so each item is a route path with `$schoolSlug`.
// Avvik (spec 0018, AC-13) is the deviation list of "Avvik og oppfølging", for every role, and
// Tiltak (spec 0019, AC-12) its follow up list, after it, then Møter (spec 0020, AC-14) and
// TEA-avvik (spec 0021, AC-10), then Hospitering (spec 0026, AC-8) for all but office.
// Oversikt waits for #29; until then the school opens on Innboks (spec 0007, AC-8).
export const navItems = [
  {
    to: '/s/$schoolSlug/innboks',
    label: () => m.nav_inbox(),
    icon: Inbox,
    roles: everyone,
    // Shows the inbox count beside it (spec 0007, AC-7).
    counts: 'inbox',
  },
  {
    // Every deviation the member may see, with filters (spec 0018, AC-13).
    to: '/s/$schoolSlug/avvik',
    label: () => m.nav_deviations(),
    icon: Flag,
    roles: everyone,
    counts: undefined,
  },
  {
    // Every follow up the member may see, "Gjelder meg" first for all but leaders (spec 0019,
    // AC-12).
    to: '/s/$schoolSlug/tiltak',
    label: () => m.nav_follow_ups(),
    icon: ListChecks,
    roles: everyone,
    counts: undefined,
  },
  {
    // Every meeting the member may see, the coming ones first (spec 0020, AC-14).
    to: '/s/$schoolSlug/moter',
    label: () => m.nav_meetings(),
    icon: Calendar,
    roles: everyone,
    counts: undefined,
  },
  {
    // Every TEA deviation the member may see, the report columns only where they read the report
    // (spec 0021, AC-10).
    to: '/s/$schoolSlug/tea-avvik',
    label: () => m.nav_tea_deviations(),
    icon: ClipboardList,
    roles: everyone,
    counts: undefined,
  },
  {
    // Every hospitering the member may see, the coming ones first (spec 0026, AC-8).
    to: '/s/$schoolSlug/hospitering',
    label: () => m.nav_hospitering(),
    icon: Eye,
    roles: staff,
    counts: undefined,
  },
  {
    // The faglig leder's people page (spec 0010, AC-2).
    to: '/s/$schoolSlug/personer',
    label: () => m.nav_people(),
    icon: Users,
    roles: leaderOnly,
    counts: undefined,
  },
  {
    // The faglig leder's school page (spec 0011, AC-1).
    to: '/s/$schoolSlug/skole',
    label: () => m.nav_school(),
    icon: School,
    roles: leaderOnly,
    counts: undefined,
  },
  {
    // The annual plan (spec 0025, AC-13), the faglig leder's only until "Min plan" (AC-11)
    // opens it to teachers and deputies.
    to: '/s/$schoolSlug/arsplan',
    label: () => m.nav_annual_plan(),
    icon: CalendarRange,
    roles: leaderOnly,
    counts: undefined,
  },
  {
    // The faglig leder's teacher list (spec 0013, AC-1).
    to: '/s/$schoolSlug/laerere',
    label: () => m.nav_teachers(),
    icon: GraduationCap,
    roles: leaderOnly,
    counts: undefined,
  },
  {
    // The faglig leder's school log (spec 0016, AC-1).
    to: '/s/$schoolSlug/logg',
    label: () => m.nav_audit_log(),
    icon: History,
    roles: leaderOnly,
    counts: undefined,
  },
  {
    // A teacher's or deputy's own card (spec 0013, AC-1).
    to: '/s/$schoolSlug/mitt-laererkort',
    label: () => m.nav_my_card(),
    icon: IdCard,
    roles: ownCard,
    counts: undefined,
  },
  {
    to: '/s/$schoolSlug/meld-avvik',
    label: () => m.nav_report(),
    icon: Plus,
    roles: everyone,
    counts: undefined,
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

// The count an item shows, if any: the open inbox items for Innboks.
export function navCount(
  item: NavItem,
  school: { readonly inboxCount?: number } | undefined,
): number {
  return item.counts === 'inbox' ? (school?.inboxCount ?? 0) : 0
}

// The pill's text, the same in the sidebar and the tab bar: no more than "99+".
export function navCountText(count: number): string {
  return count > 99 ? m.nav_count_many() : String(count)
}

export function navCountLabel(count: number): string {
  return count === 1 ? m.nav_inbox_count_one() : m.nav_inbox_count({ count })
}
