import { m } from '@gront-lys/i18n/messages'
import { cn } from '@gront-lys/ui/cn'
import { Icon } from '@gront-lys/ui/icon'
import { Tooltip } from '@gront-lys/ui/tooltip'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'
import type { ShellSchool } from './app-shell'
import { navCount, navCountLabel, navCountText, navFor, navHref } from './nav'

// `aria-current="page"` comes from the router's Link on the active item. In the sidebar the rows are 40px; in the
// phone sheet they are 48px. A collapsed sidebar shows icons only: the label stays for screen readers and a tooltip
// shows it on hover and focus.
export function NavList({
  school,
  variant = 'sidebar',
  collapsed = false,
  onNavigate,
}: {
  readonly school: ShellSchool | undefined
  readonly variant?: 'sidebar' | 'sheet'
  readonly collapsed?: boolean
  readonly onNavigate?: (to: string) => void
}) {
  return (
    <nav aria-label={m.nav_label()}>
      <ul className="flex flex-col gap-1">
        {(school ? navFor(school.role) : []).map((item) => {
          const href = navHref(item, school?.slug ?? '')
          const count = navCount(item, school)
          const link = (
            <Link
              to={item.to}
              params={{ schoolSlug: school?.slug ?? '' }}
              // A page under the item's path (a teacher card under Lærere, "Nytt tiltak" under Tiltak)
              // marks it current too (issue 164).
              activeOptions={{ exact: false }}
              onClick={() => onNavigate?.(href)}
              className={cn(
                'flex items-center gap-3 rounded-control px-3 text-nav font-medium text-text-muted no-underline visited:text-text-muted hover:bg-nav-current-bg hover:text-text aria-[current=page]:bg-nav-current-bg aria-[current=page]:font-semibold aria-[current=page]:text-text',
                variant === 'sheet' ? 'min-h-12' : 'min-h-10',
                collapsed && 'justify-center px-0',
              )}
            >
              <span className="relative flex">
                <Icon icon={item.icon} />
                {collapsed && count > 0 ? (
                  <span
                    aria-hidden
                    className="absolute -top-1 -right-1 size-2 rounded-full bg-text"
                  />
                ) : null}
              </span>
              {collapsed ? (
                <VisuallyHidden>{item.label()}</VisuallyHidden>
              ) : (
                item.label()
              )}
              {count > 0 ? (
                <>
                  {collapsed ? null : (
                    <span
                      aria-hidden
                      className="ml-auto rounded-full border border-border bg-bg px-2 text-xs font-semibold tabular-nums"
                    >
                      {navCountText(count)}
                    </span>
                  )}
                  <VisuallyHidden>, {navCountLabel(count)}</VisuallyHidden>
                </>
              ) : null}
            </Link>
          )
          return (
            <li key={item.to}>
              {collapsed ? (
                <Tooltip label={item.label()}>{link}</Tooltip>
              ) : (
                link
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
