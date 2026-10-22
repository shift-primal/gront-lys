import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { toneIcons } from './badge'
import { Icon } from './icon'

export type StatusBandTone = 'ok' | 'warning' | 'danger'

const tones = {
  ok: 'border-ok-bd bg-ok-bg',
  warning: 'border-warning-bd bg-warning-bg',
  danger: 'border-danger-bd bg-danger-bg',
} as const satisfies Record<StatusBandTone, string>

const marks = {
  ok: 'text-ok',
  warning: 'text-warning',
  danger: 'text-danger',
} as const satisfies Record<StatusBandTone, string>

// The band at the top of I dag (spec 0032, AC-9): the state's icon and word in capitals, one lead
// sentence, a counts line and an optional link to the fix. It runs edge to edge, and its text keeps
// the page gutter from the fill's edges. The status is never told by colour alone: icon and word.
export function StatusBand({
  tone,
  stateLabel,
  lead,
  counts,
  action,
}: {
  readonly tone: StatusBandTone
  readonly stateLabel: string
  readonly lead: string
  readonly counts?: ReactNode
  readonly action?: ReactNode
}) {
  return (
    <div
      data-band
      className={cn(
        '-mx-gutter flex gap-3 border-b px-gutter pt-4 pb-4.5',
        tones[tone],
      )}
    >
      <Icon icon={toneIcons[tone]} className={cn('mt-0.5', marks[tone])} />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-label font-bold uppercase tracking-label',
            marks[tone],
          )}
        >
          {stateLabel}
        </p>
        <p className="mt-1 text-balance text-xl font-semibold leading-tight tracking-heading text-text">
          {lead}
        </p>
        {counts ? (
          <p className="mt-1.5 text-sm text-text-muted tabular-nums">
            {counts}
          </p>
        ) : null}
        {action ? <div className="mt-1 text-sm">{action}</div> : null}
      </div>
    </div>
  )
}
