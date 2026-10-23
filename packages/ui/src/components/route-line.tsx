import type { CSSProperties } from 'react'
import { cn } from '../lib/cn'

// A case's steps as a route line (spec 0032, AC-18): the kind's own steps in order, the ones passed
// filled, the current one ringed and `aria-current="step"`. The first stop sits on the content's left
// edge, the last on its right edge, the rest evenly between; the line advances in `--motion-slow`.
// `current` none (a cancelled case) marks no stop. `label` names the list.
export function RouteLine({
  label,
  steps,
  current,
}: {
  readonly label: string
  readonly steps: readonly { readonly key: string; readonly label: string }[]
  readonly current: string | undefined
}) {
  const at = steps.findIndex((step) => step.key === current)
  const progress = steps.length > 1 && at > 0 ? at / (steps.length - 1) : 0
  return (
    <ol
      aria-label={label}
      data-route-line
      className="route-line"
      style={
        {
          '--route-n': steps.length,
          '--route-p': progress,
        } as CSSProperties
      }
    >
      {steps.map((step, index) => {
        const now = index === at
        const done = at >= 0 && index < at
        return (
          <li
            key={step.key}
            aria-current={now ? 'step' : undefined}
            className={cn(
              'route-stop text-xs leading-snug',
              now ? 'font-bold text-text' : 'text-text-muted',
            )}
            style={{ '--route-i': index } as CSSProperties}
          >
            <span
              data-route-stop
              aria-hidden="true"
              className={cn(
                'block size-(--size-stop) shrink-0 rounded-full border-4 transition-colors duration-(--motion-slow) ease-ui',
                done && 'border-text bg-text',
                now &&
                  'border-text bg-surface ring-2 ring-text ring-offset-2 ring-offset-bg',
                !done && !now && 'border-border bg-bg',
              )}
            />
            <span className="break-words">{step.label}</span>
          </li>
        )
      })}
    </ol>
  )
}
