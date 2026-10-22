import type { ReactNode } from 'react'

// Facts as label and value pairs (Ansvarlig, Frist, …): stacked on a phone, side by side from 640px, a
// hairline between the pairs.
export function DescriptionList({
  items,
}: {
  readonly items: readonly {
    readonly term: string
    readonly detail: ReactNode
  }[]
}) {
  return (
    <dl className="flex flex-col divide-y divide-border">
      {items.map((item) => (
        <div
          key={item.term}
          className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid sm:grid-cols-3 sm:gap-4"
        >
          <dt className="text-sm text-text-muted">{item.term}</dt>
          <dd className="m-0 min-w-0 font-medium wrap-anywhere sm:col-span-2">
            {item.detail}
          </dd>
        </div>
      ))}
    </dl>
  )
}
