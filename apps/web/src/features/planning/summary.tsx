import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Link } from '@tanstack/react-router'
import type { PlanSummaryView } from './actions'

// The annual plan's Innboks line (spec 0025, AC-15), until real inbox items come with #29: the
// faglig leder's overdue lines, linked to the oldest year that has one, or a teacher's or deputy
// lead's executions to confirm, linked to "Min plan". Nothing at zero. A badge, not a live
// region, as the readiness line beside it.
export function PlanSummary({
  schoolSlug,
  summary,
}: {
  readonly schoolSlug: string
  readonly summary: PlanSummaryView
}) {
  if (summary.count === 0) return null
  const one = summary.count === 1
  if (summary.kind === 'overdue') {
    return (
      <p className="flex flex-wrap items-center gap-3">
        <Badge tone="danger">
          {one
            ? m.plan_summary_overdue_one()
            : m.plan_summary_overdue({ count: summary.count })}
        </Badge>
        <Link
          to="/s/$schoolSlug/arsplan"
          params={{ schoolSlug }}
          search={{ ar: summary.year, status: 'forsinket' }}
        >
          {m.plan_summary_overdue_link()}
        </Link>
      </p>
    )
  }
  return (
    <p className="flex flex-wrap items-center gap-3">
      <Badge tone="info">
        {one
          ? m.plan_summary_confirm_one()
          : m.plan_summary_confirm({ count: summary.count })}
      </Badge>
      <Link
        to="/s/$schoolSlug/arsplan"
        params={{ schoolSlug }}
        search={{ ar: summary.year }}
      >
        {m.plan_summary_confirm_link()}
      </Link>
    </p>
  )
}
