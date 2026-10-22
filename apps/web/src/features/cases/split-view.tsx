import { m } from '@gront-lys/i18n/messages'
import { cn } from '@gront-lys/ui/cn'
import { PageHeader } from '@gront-lys/ui/page-header'
import { PaneHint } from '@gront-lys/ui/pane-hint'
import { Link, Outlet, useMatch, useParams } from '@tanstack/react-router'
import type { TodayData } from '#/features/inbox/load-today'
import { TodayPage } from '#/features/inbox/today-page'
import type { MeetingList } from '#/features/meetings/actions'
import { MeetingListPage } from '#/features/meetings/meeting-list-page'
import type { SakerList } from './saker-actions'
import { SakerPage } from './saker-page'

export type SplitData =
  | { readonly source: 'saker'; readonly list: SakerList }
  | { readonly source: 'i-dag'; readonly today: TodayData }
  | { readonly source: 'moter'; readonly list: MeetingList }

// The split view (spec 0032, AC-16): from 1024px the list `fra` names (5 parts) and the record
// (6 parts) side by side with a hairline between; below it the record replaces the list. Each
// pane is a column padded by the gutter, so rows and bands inside it still run edge to edge.
export function SplitView({
  schoolSlug,
  data,
}: {
  readonly schoolSlug: string
  readonly data: SplitData
}) {
  const record = useMatch({
    from: '/s/$schoolSlug/saker/$reference',
    shouldThrow: false,
  })
  const selected = record?.params.reference
  return (
    <div className="lg:-mx-gutter lg:grid lg:grid-cols-11 lg:divide-x lg:divide-border">
      <div
        className={cn(
          'min-w-0 lg:col-span-5 lg:px-gutter',
          selected !== undefined && 'hidden lg:block',
        )}
      >
        <SplitList schoolSlug={schoolSlug} data={data} selected={selected} />
      </div>
      <div
        className={cn(
          'min-w-0 lg:col-span-6 lg:px-gutter',
          selected === undefined && 'hidden lg:block',
        )}
      >
        <Outlet />
      </div>
    </div>
  )
}

function SplitList({
  schoolSlug,
  data,
  selected,
}: {
  readonly schoolSlug: string
  readonly data: SplitData
  readonly selected: string | undefined
}) {
  switch (data.source) {
    case 'i-dag':
      return (
        <TodayPage
          schoolSlug={schoolSlug}
          items={data.today.items}
          plan={data.today.plan}
          readiness={data.today.readiness}
          now={data.today.now}
          selected={selected}
        />
      )
    case 'moter':
      return (
        <MeetingListPage
          schoolSlug={schoolSlug}
          list={data.list}
          selected={selected}
        />
      )
    case 'saker':
      return (
        <SakerPage
          schoolSlug={schoolSlug}
          list={data.list}
          selected={selected}
        />
      )
  }
}

// The right pane with nothing open: one quiet line (desktop only; a phone shows the list).
export function RecordHint() {
  return (
    <div className="hidden lg:block">
      <PaneHint>{m.saker_pane_hint()}</PaneHint>
    </div>
  )
}

// A record that is missing or not visible: the same words for both (spec 0007, AC-9), in the
// record's pane with a link back to the list.
export function RecordNotFound() {
  const { schoolSlug } = useParams({ strict: false })
  return (
    <div className="flex flex-col gap-4 py-6">
      <PageHeader
        title={m.case_not_found_title()}
        lead={m.case_not_found_text()}
      />
      {schoolSlug ? (
        <p>
          <Link
            to="/s/$schoolSlug/saker"
            params={{ schoolSlug }}
            className="font-semibold"
          >
            {m.case_back({ list: m.nav_cases() })}
          </Link>
        </p>
      ) : null}
    </div>
  )
}
