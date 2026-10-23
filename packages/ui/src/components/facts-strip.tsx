import { cn } from '../lib/cn'

export type Fact = {
  readonly label: string
  readonly value: string
  // A smaller line under the value ("14. november 2026").
  readonly sub?: string
  readonly tone?: 'warning' | 'danger' | 'ok' | 'muted'
}

const tones = {
  warning: 'text-warning',
  danger: 'text-danger',
  ok: 'text-ok',
  muted: 'text-text-muted',
} as const

// A record's facts (spec 0032, AC-17): two or three cells in a band edge to edge, hairlines between
// them, the first value large. Every cell keeps the gutter from the band's edges (`data-band`, the
// check of AC-26).
export function FactsStrip({ facts }: { readonly facts: readonly Fact[] }) {
  return (
    <dl
      data-band
      className={cn(
        '-mx-gutter grid divide-x divide-border border-y border-border bg-surface framed:sm:border-x',
        facts.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
      )}
    >
      {facts.map((fact, index) => (
        <div
          key={fact.label}
          className="min-w-0 px-3 pt-3 pb-3.5 first:pl-gutter last:pr-gutter"
        >
          <dt className="mb-1 text-label font-bold uppercase tracking-label text-text-muted">
            {fact.label}
          </dt>
          <dd
            className={cn(
              'font-semibold tabular-nums wrap-anywhere',
              index === 0 && 'text-xl leading-tight',
              fact.tone && tones[fact.tone],
            )}
          >
            {fact.value}
          </dd>
          {fact.sub ? (
            <dd className="mt-1 text-xs text-text-muted">{fact.sub}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  )
}
