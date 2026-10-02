import { m } from '@gront-lys/i18n/messages'
import { Badge, type BadgeTone } from '@gront-lys/ui/badge'

// The one word for each tone (the design's global rule). A status always shows its icon and its word; screens pass
// their own words (for example "Forfalt for 17 dager") as children when they have a more precise one.
export const statusWord: Record<BadgeTone, () => string> = {
  ok: () => m.status_ok(),
  warning: () => m.status_warning(),
  danger: () => m.status_danger(),
  info: () => m.status_info(),
  neutral: () => m.status_neutral(),
}

export function StatusBadge({
  tone,
  children,
}: {
  readonly tone: BadgeTone
  readonly children?: string
}) {
  return <Badge tone={tone}>{children ?? statusWord[tone]()}</Badge>
}
