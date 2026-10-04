import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { Menu } from '@gront-lys/ui/icons'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'
import type { ShellSchool } from './app-shell'
import { navCount, navCountLabel, navFor } from './nav'

const TABS = 4

const tabStyles =
  'group flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium text-text-muted no-underline visited:text-text-muted aria-[current=page]:font-semibold aria-[current=page]:text-text'
const pillStyles =
  'relative flex h-7.5 w-13 items-center justify-center rounded-full group-aria-[current=page]:bg-nav-current-bg group-hover:bg-nav-current-bg'

// The phone tab bar below 1024px: the first four nav items, then Meny, which opens the whole menu as a bottom sheet.
export function TabBar({
  school,
  onOpenMenu,
}: {
  readonly school: ShellSchool | undefined
  readonly onOpenMenu: () => void
}) {
  const items = school ? navFor(school.role).slice(0, TABS) : []
  return (
    <nav
      aria-label={m.nav_tabs_label()}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface lg:hidden"
    >
      <ul className="flex">
        {items.map((item) => {
          const count = navCount(item, school)
          return (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                params={{ schoolSlug: school?.slug ?? '' }}
                activeOptions={{ exact: true }}
                className={tabStyles}
              >
                <span className={pillStyles}>
                  <Icon icon={item.icon} />
                  {count > 0 ? (
                    <span
                      aria-hidden
                      className="absolute -top-1 right-1 flex size-5 items-center justify-center rounded-full bg-text text-xs font-semibold text-bg tabular-nums"
                    >
                      {count > 99 ? m.nav_count_many() : count}
                    </span>
                  ) : null}
                </span>
                {item.label()}
                {count > 0 ? (
                  <VisuallyHidden>, {navCountLabel(count)}</VisuallyHidden>
                ) : null}
              </Link>
            </li>
          )
        })}
        <li className="flex-1">
          <button type="button" onClick={onOpenMenu} className={tabStyles}>
            <span className={pillStyles}>
              <Icon icon={Menu} />
            </span>
            {m.nav_menu_tab()}
          </button>
        </li>
      </ul>
    </nav>
  )
}
