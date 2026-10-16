import type { ReadinessCounts } from '@gront-lys/core/readiness'
import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import { Link } from '@tanstack/react-router'

// The Innboks line for the faglig leder (spec 0022, AC-10): the board's counts, never its own. A
// badge, not a live region: it is the page's state on load, not the answer to an action.
export function ReadinessSummary({
  schoolSlug,
  counts,
}: {
  readonly schoolSlug: string
  readonly counts: ReadinessCounts
}) {
  const ready = counts.red === 0 && counts.yellow === 0
  return (
    <p className="flex flex-wrap items-center gap-3">
      <Badge tone={ready ? 'ok' : counts.red > 0 ? 'danger' : 'warning'}>
        {ready
          ? m.readiness_summary_ok()
          : m.readiness_summary_gaps({
              red: counts.red,
              yellow: counts.yellow,
            })}
      </Badge>
      <Link to="/s/$schoolSlug/laerere/klasser" params={{ schoolSlug }}>
        {m.readiness_summary_link()}
      </Link>
    </p>
  )
}
