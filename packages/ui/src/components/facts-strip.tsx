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

// The longest word a phone cell holds without breaking it, by cell count: the large first value,
// the other values, the capital labels. Counted in characters, which is close enough at these sizes.
const phoneFit = {
  2: { first: 14, value: 18, label: 15 },
  3: { first: 9, value: 12, label: 11 },
} as const

const longestWord = (text: string) =>
  Math.max(...text.split(/\s+/).map((word) => word.length))

// On a phone, a word too long for its cell ("Trafikklærer", an org number's label) would break
// mid word, so the strip turns into rows instead: the first fact alone, the rest under it.
function stacksOnPhone(facts: readonly Fact[]): boolean {
  const fit = phoneFit[facts.length === 2 ? 2 : 3]
  return facts.some(
    (fact, index) =>
      longestWord(fact.value) > (index === 0 ? fit.first : fit.value) ||
      longestWord(fact.label) > fit.label,
  )
}

// A record's facts (spec 0032, AC-17): two or three cells in a band edge to edge, hairlines between
// them, the first value large. Every cell keeps the gutter from the band's edges (`data-band`, the
// check of AC-26).
export function FactsStrip({ facts }: { readonly facts: readonly Fact[] }) {
  const stacked = stacksOnPhone(facts)
  const columns = facts.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
  return (
    <dl
      data-band
      className={cn(
        '-mx-gutter grid border-y border-border bg-surface framed:sm:border-x',
        stacked
          ? cn(
              'grid-cols-2 gap-px bg-border sm:gap-0 sm:divide-x sm:divide-border sm:bg-surface',
              columns,
            )
          : cn(
              'divide-x divide-border',
              facts.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
            ),
      )}
    >
      {facts.map((fact, index) => (
        <div
          key={fact.label}
          className={cn(
            'min-w-0 px-3 pt-3 pb-3.5 first:pl-gutter last:pr-gutter',
            stacked && [
              'bg-surface sm:col-span-1',
              // The first fact takes the first row, a fact left alone on the last row takes it too,
              // and the cell that now starts a row keeps the gutter.
              (index === 0 || (facts.length === 2 && index === 1)) &&
                'col-span-2 pr-gutter',
              index === 1 && 'pl-gutter sm:pl-3',
              index === 0 && 'sm:pr-3',
            ],
          )}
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
