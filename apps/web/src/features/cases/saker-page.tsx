import {
  countdownView,
  meeting,
  minutesMissing,
  type SakerRow,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'
import { EmptyState } from '@gront-lys/ui/empty-state'
import { KindBadge } from '@gront-lys/ui/kind-badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { badgeCode, CaseCountdown, kindOf } from './case-row'
import { stepLabel } from './labels'

// Saker (spec 0032, AC-14): one list for every kind of case the member may see, open cases most
// urgent first. The kind chips, the Filtrer sheet and "Vis flere" come in M2.
export function SakerPage({
  schoolSlug,
  rows,
  more,
  now,
}: {
  readonly schoolSlug: string
  readonly rows: readonly SakerRow[]
  readonly more: boolean
  readonly now: Date
}) {
  return (
    <div>
      <PageHeader title={m.nav_cases()} />
      {rows.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            heading={m.saker_empty_title()}
            text={m.saker_empty_text()}
            action={
              <Link to="/s/$schoolSlug/meld-avvik" params={{ schoolSlug }}>
                {m.nav_report()}
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <p className="mt-4 mb-2 text-sm text-text-muted">
            {more
              ? m.saker_meta_many({ count: rows.length })
              : m.saker_meta({ count: rows.length })}
          </p>
          <ListRows>
            {rows.map((row) => (
              <SakerListRow
                key={row.reference}
                row={row}
                schoolSlug={schoolSlug}
                now={now}
              />
            ))}
          </ListRows>
        </>
      )}
    </div>
  )
}

function SakerListRow({
  row,
  schoolSlug,
  now,
}: {
  readonly row: SakerRow
  readonly schoolSlug: string
  readonly now: Date
}) {
  const view = countdownView(
    {
      ...row,
      minutesMissing:
        row.kind === meeting.key &&
        minutesMissing({ stage: row.stage, dueOn: row.dueOn }, osloDay(now)),
    },
    now,
  )
  const step = stepLabel(row.kind, row.stepKey)
  const meta = row.ownerName
    ? m.saker_row_meta({ step, owner: row.ownerName })
    : step
  return (
    <ListRow
      render={
        <Link
          to="/s/$schoolSlug/sak/$reference"
          params={{ schoolSlug, reference: row.reference }}
        />
      }
      reference={row.reference}
      lead={
        <KindBadge kind={kindOf(row.kind)} code={badgeCode(row.reference)} />
      }
      title={row.title}
      meta={meta}
      trail={<CaseCountdown view={view} type={row.kind} />}
    />
  )
}
