import { m } from '@gront-lys/i18n/messages'
import { buttonStyles } from '@gront-lys/ui/button'
import { cn } from '@gront-lys/ui/cn'
import { Icon } from '@gront-lys/ui/icon'
import { Plus } from '@gront-lys/ui/icons'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'
import type { ShellSchool } from './app-shell'
import {
  type NavItem,
  navCount,
  navCountLabel,
  navCountText,
  navFor,
} from './nav'
import { useReportProblem } from './report-problem'

// The current item: bold text and a thin outline in the primary colour at the control radius; no
// fill and no bar on its edge (spec 0032, AC-7). `aria-current="page"` comes from the router. The
// outline is a border every item carries (transparent until current), not an inset shadow: a
// shadow of a fractional width left stray pixels behind in Chrome when the current item changed.
export const navLinkStyles =
  'flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-control border-(length:--w-outline) border-transparent px-3 text-start font-medium text-text no-underline visited:text-text hover:bg-hover aria-[current=page]:border-primary aria-[current=page]:font-bold aria-[current=page]:text-primary'

const labelStyles =
  'mx-3 mt-5 mb-1.5 text-xs font-bold uppercase tracking-label text-text-muted'

function NavLink({
  item,
  school,
}: {
  readonly item: NavItem
  readonly school: ShellSchool
}) {
  const count = navCount(item, school)
  return (
    <Link
      to={item.to}
      params={{ schoolSlug: school.slug }}
      // A page under the item's path (a teacher card under Lærere) marks it current too (issue 164).
      activeOptions={{ exact: false }}
      className={navLinkStyles}
    >
      {item.label(school.role)}
      {count > 0 ? (
        <>
          <span
            aria-hidden
            className="min-w-6 rounded-badge bg-text px-1.5 text-center text-label font-bold text-surface tabular-nums"
          >
            {navCountText(count)}
          </span>
          <VisuallyHidden>, {navCountLabel(count)}</VisuallyHidden>
        </>
      ) : null}
    </Link>
  )
}

// The desktop sidebar from 1024px (spec 0032, AC-7): the Meld button on top, then the groups with
// their capital labels, "Konto" at the bottom. One `nav` named Hovedmeny (spec 0005, AC-4).
export function Sidebar({ school }: { readonly school: ShellSchool }) {
  const openReport = useReportProblem()
  return (
    <nav
      aria-label={m.nav_label()}
      className="hidden border-r border-border bg-surface px-4 py-5 lg:sticky lg:top-topbar lg:flex lg:h-sidebar-h lg:w-sidebar lg:shrink-0 lg:flex-col lg:overflow-y-auto"
    >
      <Link
        to="/s/$schoolSlug/meld-avvik"
        params={{ schoolSlug: school.slug }}
        className={cn(
          buttonStyles({ variant: 'primary' }),
          'mb-5 no-underline visited:text-on-primary',
        )}
      >
        <Icon icon={Plus} />
        {m.nav_meld()}
      </Link>
      {navFor(school.role).map((group) => (
        <div key={group.key}>
          {group.label ? <p className={labelStyles}>{group.label()}</p> : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink item={item} school={school} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto pt-5">
        <p className={labelStyles}>{m.nav_group_account()}</p>
        <ul className="flex flex-col gap-0.5">
          <li>
            <Link to="/konto" className={navLinkStyles}>
              {m.nav_settings()}
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={openReport}
              className={navLinkStyles}
            >
              {m.support_report_open()}
            </button>
          </li>
        </ul>
      </div>
    </nav>
  )
}
