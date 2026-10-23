import { Link, useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { listOwnerOf, type NavItem } from './nav'

// One nav item's link, for the sidebar and the tab bar alike. A page under the item's path (a
// teacher card under Lærere) marks it current too (issue 164). A record opened from I dag or Møter
// marks that list instead of Saker (spec 0032, AC-16): Saker counts as current only while `fra` is
// absent, and the owning item takes `aria-current` itself, since the router sees only Saker's path.
export function NavItemLink({
  item,
  schoolSlug,
  className,
  children,
}: {
  readonly item: NavItem
  readonly schoolSlug: string
  readonly className: string
  readonly children: ReactNode
}) {
  const owner = useLocation({ select: listOwnerOf })
  return (
    <Link
      to={item.to}
      params={{ schoolSlug }}
      search={item.to === '/s/$schoolSlug/saker' ? { fra: undefined } : {}}
      activeOptions={{ exact: false, explicitUndefined: true }}
      inactiveProps={
        owner === item.to ? { 'aria-current': 'page' as const } : undefined
      }
      className={className}
    >
      {children}
    </Link>
  )
}
