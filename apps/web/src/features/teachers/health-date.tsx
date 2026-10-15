import { m } from '@gront-lys/i18n/messages'
import { Badge } from '@gront-lys/ui/badge'
import type { TeacherCardView } from './actions'
import { day, healthWord } from './words'

// The date with "Utløpt" or "Utløper snart" (AC-7).
export function HealthDate({ card }: { readonly card: TeacherCardView }) {
  if (!card.health) return <>{m.teachers_not_filled()}</>
  const warning = healthWord(card.healthWarning)
  return (
    <span className="flex flex-wrap items-center gap-2">
      {day(card.health.validUntil)}
      {warning ? <Badge tone={warning.tone}>{warning.text}</Badge> : null}
    </span>
  )
}
