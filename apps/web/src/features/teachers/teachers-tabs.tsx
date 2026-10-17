import { m } from '@gront-lys/i18n/messages'
import { TabCount, TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { Link } from '@tanstack/react-router'

// "Lærere" and "Klasser" (spec 0022): two pages behind one header, as links so a reload and the
// back button keep the tab. `red` is the board's "må fikses" count (AC-9).
export function TeachersTabs({
  schoolSlug,
  red,
}: {
  readonly schoolSlug: string
  readonly red: number
}) {
  const exact = { exact: true, includeSearch: false } as const
  return (
    <TabNav label={m.teachers_tabs_label()}>
      <Link
        to="/s/$schoolSlug/laerere"
        params={{ schoolSlug }}
        search={{}}
        activeOptions={exact}
        className={tabLinkStyles}
      >
        {m.teachers_tab_teachers()}
      </Link>
      <Link
        to="/s/$schoolSlug/laerere/klasser"
        params={{ schoolSlug }}
        activeOptions={exact}
        className={tabLinkStyles}
        aria-label={
          red > 0 ? m.teachers_tab_classes_count({ count: red }) : undefined
        }
      >
        {m.teachers_tab_classes()}
        {red > 0 ? <TabCount>{red}</TabCount> : null}
      </Link>
    </TabNav>
  )
}
