import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { Link } from '@tanstack/react-router'
import { navItems } from './nav'

// `aria-current="page"` comes from the router's Link on the active item.
export function NavList({
  onNavigate,
}: {
  readonly onNavigate?: (to: string) => void
}) {
  return (
    <nav aria-label={m.nav_label()}>
      <ul className="flex flex-col gap-1">
        {navItems.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              onClick={() => onNavigate?.(item.to)}
              className="flex min-h-control items-center gap-3 rounded-control px-3 font-medium text-text no-underline visited:text-text hover:bg-nav-current-bg aria-[current=page]:bg-nav-current-bg"
            >
              <Icon icon={item.icon} />
              {item.label()}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
