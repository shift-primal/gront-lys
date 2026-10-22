import { m } from '@gront-lys/i18n/messages'
import { TabCount, TabNav, tabLinkStyles } from '@gront-lys/ui/tab-nav'
import { VisuallyHidden } from '@gront-lys/ui/visually-hidden'
import { Link } from '@tanstack/react-router'

// "Lærere", "Godkjenninger" (spec 0030) and "Klasser" (spec 0022): three pages behind one header,
// as links so a reload and the back button keep the tab. `red` is the board's "må fikses" count (AC-9).
// Beside an open card (`onCard`) the "Lærere" tab is still the current one (spec 0032, AC-16).
export function TeachersTabs({
  schoolSlug,
  red,
  onCard = false,
}: {
  readonly schoolSlug: string
  readonly red: number
  readonly onCard?: boolean
}) {
  const exact = { exact: true, includeSearch: false } as const
  return (
    <TabNav label={m.teachers_tabs_label()}>
      <Link
        to="/s/$schoolSlug/laerere"
        params={{ schoolSlug }}
        search={{}}
        activeOptions={{ ...exact, exact: !onCard }}
        className={tabLinkStyles}
      >
        {m.teachers_tab_teachers()}
      </Link>
      <Link
        to="/s/$schoolSlug/laerere/godkjenninger"
        params={{ schoolSlug }}
        activeOptions={exact}
        className={tabLinkStyles}
      >
        {m.teachers_tab_approvals()}
      </Link>
      <Link
        to="/s/$schoolSlug/laerere/klasser"
        params={{ schoolSlug }}
        activeOptions={exact}
        className={tabLinkStyles}
      >
        {red > 0 ? (
          // The name comes from the hidden text, not an aria-label: axe's
          // label-content-name-mismatch wants a label to contain the visible "Klasser2".
          <>
            <span aria-hidden="true">{m.teachers_tab_classes()}</span>
            <TabCount>{red}</TabCount>
            <VisuallyHidden>
              {m.teachers_tab_classes_count({ count: red })}
            </VisuallyHidden>
          </>
        ) : (
          m.teachers_tab_classes()
        )}
      </Link>
    </TabNav>
  )
}
