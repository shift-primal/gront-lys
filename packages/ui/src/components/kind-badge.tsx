import { cn } from '../lib/cn'

export type CaseKind = 'avv' | 'tea' | 'til' | 'hos' | 'mot' | 'plan'

const kinds = {
  avv: 'bg-kind-avv',
  tea: 'bg-kind-tea',
  til: 'bg-kind-til',
  hos: 'bg-kind-hos',
  mot: 'bg-kind-mot',
  plan: 'bg-kind-plan',
} as const satisfies Record<CaseKind, string>

// The kind's code and number, like a line number ("TEA 3", "AVV 4", or "PLAN" alone), white on the
// kind colour (spec 0032, AC-12). A kind colour never stands for a status. Hidden from screen readers:
// the row's accessible name says the reference in its stored form ("TEA-3").
export function KindBadge({
  kind,
  code,
  className,
}: {
  readonly kind: CaseKind
  readonly code: string
  readonly className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex h-7.5 min-w-13 shrink-0 items-center justify-center whitespace-nowrap rounded-badge px-1.5 text-label font-bold text-on-kind tabular-nums',
        kinds[kind],
        className,
      )}
    >
      {code}
    </span>
  )
}
