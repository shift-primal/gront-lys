import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { PaneHint } from '@gront-lys/ui/pane-hint'
import { Link, Outlet, useMatch, useParams } from '@tanstack/react-router'
import { SplitPanes } from '#/features/shell/split-panes'
import type { TeacherListRow } from './actions'
import type { TeacherListFilters } from './search'
import { TeacherListPage } from './teacher-list'

export type TeacherList = {
  readonly rows: readonly TeacherListRow[]
  readonly page: number
  readonly pageCount: number
  readonly classChoices: readonly {
    readonly code: string
    readonly label: string
  }[]
  readonly red: number
  readonly filters: TeacherListFilters
}

// The teacher list and a card side by side (spec 0032, AC-16, `SplitPanes`), as Saker and its
// record. With no list (a teacher or deputy on their own card) the card is the page.
export function TeacherSplit({
  schoolSlug,
  list,
}: {
  readonly schoolSlug: string
  readonly list: TeacherList | undefined
}) {
  const card = useMatch({
    from: '/s/$schoolSlug/laerere/_liste/$memberId',
    shouldThrow: false,
  })
  const selected = card?.params.memberId
  if (!list) return <Outlet />
  return (
    <SplitPanes
      open={selected !== undefined}
      list={
        <TeacherListPage
          schoolSlug={schoolSlug}
          list={list}
          selected={selected}
        />
      }
    >
      <Outlet />
    </SplitPanes>
  )
}

// The right pane with no card open: one quiet line (desktop only; a phone shows the list).
export function TeacherHint() {
  return (
    <div className="hidden lg:block">
      <PaneHint>{m.teachers_pane_hint()}</PaneHint>
    </div>
  )
}

// A card that is missing or not the viewer's to see: the same words for both, in the card's pane,
// with a link back to the list for the one who has it.
export function TeacherNotFound() {
  const { schoolSlug } = useParams({ strict: false })
  const list = useMatch({
    from: '/s/$schoolSlug/laerere/_liste',
    shouldThrow: false,
    select: (match) => match.loaderData?.list !== undefined,
  })
  return (
    <div className="flex flex-col gap-4 py-6">
      <PageHeader
        title={m.teachers_card_not_found_title()}
        lead={m.teachers_card_not_found_text()}
      />
      {schoolSlug && list ? (
        <p>
          <Link
            to="/s/$schoolSlug/laerere"
            params={{ schoolSlug }}
            className="font-semibold"
          >
            {m.teachers_card_back()}
          </Link>
        </p>
      ) : null}
    </div>
  )
}
