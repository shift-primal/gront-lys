import { cn } from '../lib/cn'

export type CountdownTone = 'neutral' | 'warning' | 'danger' | 'muted'

const tones = {
  neutral: 'text-text',
  warning: 'text-warning',
  danger: 'text-danger',
  muted: 'text-text-muted',
} as const satisfies Record<CountdownTone, string>

// A due date as a countdown on a row (spec 0032, AC-13). The caller computes the view (core's
// `countdownView`) and the words: `prefix` sits small above ("om", "frist"), `value` is the big
// number or a word ("i morgen", "14. nov."), `unit` follows the number ("dager"). `text` is the same
// words on one line, read out in place of the visual parts.
export function Countdown({
  tone,
  prefix,
  value,
  unit,
  text,
  className,
}: {
  readonly tone: CountdownTone
  readonly prefix?: string
  readonly value: string
  readonly unit?: string
  readonly text: string
  readonly className?: string
}) {
  const numeric = unit !== undefined
  return (
    <span
      className={cn(
        'inline-flex shrink-0 flex-col items-end whitespace-nowrap text-right leading-none tabular-nums',
        className,
      )}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden className="contents">
        {prefix ? (
          <span className="mb-1 text-xs text-text-muted">{prefix}</span>
        ) : null}
        <span className={cn('font-semibold', tones[tone])}>
          {numeric ? (
            <>
              <span className="text-2xl tracking-heading">{value}</span>
              <span className="ms-1 text-sm">{unit}</span>
            </>
          ) : (
            <span
              className={cn(
                tone === 'muted' ? 'text-sm font-medium' : 'text-lg',
              )}
            >
              {value}
            </span>
          )}
        </span>
      </span>
    </span>
  )
}
