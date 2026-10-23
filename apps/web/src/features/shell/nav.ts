import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import {
  Calendar,
  CalendarRange,
  ClipboardList,
  GraduationCap,
  History,
  House,
  IdCard,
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
// The annual plan is never for office (spec 0025, AC-13).
const staff: readonly MemberRole[] = ['faglig_leder', 'deputy_lead', 'teacher']
const ownCard: readonly MemberRole[] = ['deputy_lead', 'teacher']

// The grouped navigation (spec 0032, AC-6). It holds only routes that exist, so no item leads to a
// dead page, and never /styleguide (spec 0005, AC-4). A new page adds its entry here in the same
// change, with the roles that see it. School pages live under /s/<slug>/ (spec 0006), so each `to`
// is a route path with `$schoolSlug`. A group with no item for the role is hidden.
//
//   Faglig leder:        I dag, Saker · Årsplan, Lærere, Møter, Personer · Skoleinformasjon, Logg
//   Faglig medansvarlig: I dag, Saker · Min plan, Møter, Mitt kort
//   Trafikklærer:        I dag, Saker · Min plan, Møter, Mitt kort
//   Kontor:              I dag, Saker, Møter
//
// "Konto" (Innstillinger, Meld fra om et problem) sits apart, at the foot of the sidebar and on Meny.
const today = {
  to: '/s/$schoolSlug/i-dag',
  label: () => m.nav_today(),
  icon: House,
  roles: everyone,
  // Shows the number of cases in Neste beside it (spec 0032, AC-10).
  counts: 'inbox',
} as const

const cases = {
  // Every case the member may see, of every kind (spec 0032, AC-14).
  to: '/s/$schoolSlug/saker',
  label: () => m.nav_cases(),
  icon: ClipboardList,
  roles: everyone,
  counts: undefined,
} as const

const annualPlan = {
  // The leader's plan; a teacher or deputy lead sees "Min plan" there (spec 0025, AC-11).
  to: '/s/$schoolSlug/arsplan',
  label: (role: MemberRole) =>
    role === 'faglig_leder' ? m.nav_annual_plan() : m.nav_my_plan(),
  icon: CalendarRange,
  roles: staff,
  counts: undefined,
} as const

const meetings = {
  to: '/s/$schoolSlug/moter',
  label: () => m.nav_meetings(),
  icon: Calendar,
  roles: everyone,
  counts: undefined,
} as const

const myCard = {
  to: '/s/$schoolSlug/mitt-laererkort',
  label: () => m.nav_my_card(),
  icon: IdCard,
  roles: ownCard,
  counts: undefined,
} as const

export const navGroups = [
  { key: 'top', label: undefined, items: [today, cases] },
  {
    key: 'plan',
    label: () => m.nav_group_plan(),
    items: [
      annualPlan,
      {
        to: '/s/$schoolSlug/laerere',
        label: () => m.nav_teachers(),
        icon: GraduationCap,
        roles: leaderOnly,
        counts: undefined,
      },
      meetings,
      {
        to: '/s/$schoolSlug/personer',
        label: () => m.nav_people(),
        icon: Users,
        roles: leaderOnly,
        counts: undefined,
      },
      myCard,
    ],
  },
  {
    key: 'school',
    label: () => m.nav_group_school(),
    items: [
      {
        to: '/s/$schoolSlug/skole',
        label: () => m.nav_school(),
        icon: School,
        roles: leaderOnly,
        counts: undefined,
      },
      {
        to: '/s/$schoolSlug/logg',
        label: () => m.nav_audit_log(),
        icon: History,
        roles: leaderOnly,
        counts: undefined,
      },
    ],
  },
] as const

export type NavGroup = (typeof navGroups)[number]
export type NavItem = NavGroup['items'][number]

type RoleGroup = {
  readonly key: NavGroup['key']
  readonly label: (() => string) | undefined
  readonly items: readonly NavItem[]
}

// The groups the role sees, each with only its items, empty groups left out (AC-6). A group
// left with one item for the role (office's Møter) joins the top group, since a heading over a
// single entry names a group that is not there.
export function navFor(role: MemberRole): readonly RoleGroup[] {
  const groups: readonly RoleGroup[] = navGroups.map((group) => ({
    key: group.key,
    label: group.label,
    items: (group.items as readonly NavItem[]).filter((item) =>
      item.roles.includes(role),
    ),
  }))
  const single = (group: RoleGroup) =>
    group.key !== 'top' && group.items.length === 1
  const joined = groups.filter(single).flatMap((group) => group.items)
  return groups
    .map((group) =>
      group.key === 'top'
        ? { ...group, items: [...group.items, ...joined] }
        : group,
    )
    .filter((group) => group.items.length > 0 && !single(group))
}

// The phone tab bar (spec 0032, AC-8): five tabs chosen by role, Meld in the middle, Meny last.
export type TabItem =
  | { readonly kind: 'link'; readonly item: NavItem }
  | { readonly kind: 'meld' }
  | { readonly kind: 'menu' }

const fourth: Record<MemberRole, NavItem> = {
  faglig_leder: annualPlan,
  deputy_lead: annualPlan,
  teacher: myCard,
  office: meetings,
}

export function tabsFor(role: MemberRole): readonly TabItem[] {
  return [
    { kind: 'link', item: today },
    { kind: 'link', item: cases },
    { kind: 'meld' },
    { kind: 'link', item: fourth[role] },
    { kind: 'menu' },
  ]
}

// A record opened from I dag or Møter lives at Saker's address (`/saker/<ref>?fra=…`), but the list
// beside it, and so the current place, is the one `fra` names (spec 0032, AC-16).
const listOwners: Readonly<Record<string, NavItem['to']>> = {
  'i-dag': today.to,
  moter: meetings.to,
}

export function listOwnerOf(location: {
  readonly pathname: string
  readonly search: { readonly fra?: unknown }
}): NavItem['to'] | undefined {
  const { fra } = location.search
  if (typeof fra !== 'string' || !/\/saker\/[^/]+$/.test(location.pathname)) {
    return undefined
  }
  return Object.hasOwn(listOwners, fra) ? listOwners[fra] : undefined
}

// The count an item shows, if any: the cases in Neste for I dag.
export function navCount(
  item: NavItem,
  school: { readonly inboxCount?: number } | undefined,
): number {
  return item.counts === 'inbox' ? (school?.inboxCount ?? 0) : 0
}

// The count's text, the same in the sidebar and the tab bar: no more than "99+".
export function navCountText(count: number): string {
  return count > 99 ? m.nav_count_many() : String(count)
}

export function navCountLabel(count: number): string {
  return count === 1 ? m.nav_inbox_count_one() : m.nav_inbox_count({ count })
}
