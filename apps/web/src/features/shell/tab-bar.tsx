import { m } from '@gront-lys/i18n/messages'
import { Icon } from '@gront-lys/ui/icon'
import { Menu, Plus } from '@gront-lys/ui/icons'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'
import type { ShellSchool } from './app-shell'
import { navCount, navCountLabel, navCountText, tabsFor } from './nav'

// The current tab: bold text in the primary colour and a 3px line above it (spec 0032, AC-8).
const tabStyles =
  'relative flex min-h-13 w-full flex-col items-center justify-center gap-0.5 rounded-control text-xs font-medium text-text-muted no-underline visited:text-text-muted focus-visible:-outline-offset-2 aria-[current=page]:font-bold aria-[current=page]:text-primary aria-[current=page]:before:absolute aria-[current=page]:before:-top-1.5 aria-[current=page]:before:h-0.75 aria-[current=page]:before:w-7 aria-[current=page]:before:bg-primary'

// The phone tab bar below 1024px (spec 0032, AC-8): five tabs chosen by role. Meld is a round
// button that rises out of the bar, its label under it; Meny opens the Meny page.
export function TabBar({ school }: { readonly school: ShellSchool }) {
  const params = { schoolSlug: school.slug }
  return (
    <nav
      aria-label={m.nav_tabs_label()}
      className="fixed inset-x-0 bottom-0 z-30 bg-surface px-1.5 pt-1.5 pb-2 shadow-bar lg:hidden"
    >
      <ul className="mx-auto grid max-w-120 grid-cols-5">
        {tabsFor(school.role).map((tab) => {
          if (tab.kind === 'meld') {
            return (
              <li key="meld">
                <Link
                  to="/s/$schoolSlug/meld-avvik"
                  params={params}
                  className="group flex min-h-13 flex-col items-center justify-end gap-0.5 text-xs font-semibold text-text no-underline visited:text-text focus-visible:outline-none"
                >
                  <span className="-mt-5.5 grid size-meld place-items-center rounded-full border-4 border-surface bg-meld text-on-meld shadow-raised group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus">
                    <Icon icon={Plus} />
                  </span>
                  {m.nav_meld()}
                </Link>
              </li>
            )
          }
          if (tab.kind === 'menu') {
            return (
              <li key="menu">
                <Link
                  to="/s/$schoolSlug/meny"
                  params={params}
                  className={tabStyles}
                >
                  <Icon icon={Menu} />
                  {m.nav_menu_tab()}
                </Link>
              </li>
            )
          }
          const { item } = tab
          const count = navCount(item, school)
          return (
            <li key={item.to}>
              <Link
                to={item.to}
                params={params}
                // A page under the item's path (a teacher card under Lærere) marks it current too
                // (issue 164).
                activeOptions={{ exact: false }}
                className={tabStyles}
              >
                <span className="relative flex">
                  <Icon icon={item.icon} />
                  {count > 0 ? (
                    <span
                      aria-hidden
                      // Grows to fit "99+" instead of spilling out of a fixed circle (issue 164).
                      className="absolute -top-1.5 left-3.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-text px-1 text-xs font-bold text-surface tabular-nums"
                    >
                      {navCountText(count)}
                    </span>
                  ) : null}
                </span>
                {item.label(school.role)}
                {count > 0 ? (
                  <VisuallyHidden>, {navCountLabel(count)}</VisuallyHidden>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
