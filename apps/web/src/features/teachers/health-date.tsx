import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import type { TeacherCardView } from './actions'
import { day } from './words'

// The delivery date, and whether it counts for the current period (spec 0023, AC-3).
export function HealthDate({ card }: { readonly card: TeacherCardView }) {
  if (!card.health) return <>{m.teachers_not_filled()}</>
  const period = card.approval?.period
  return (
    <span className="flex flex-wrap items-center gap-2">
      {day(card.health.deliveredOn)}
      {period ? (
        card.approval?.healthCounted ? (
          <Badge tone="ok">{m.teachers_health_counted()}</Badge>
        ) : (
          <Badge tone="neutral">{m.teachers_health_not_counted()}</Badge>
        )
      ) : null}
    </span>
  )
}
