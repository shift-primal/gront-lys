import type { ReactNode } from 'react'

// Facts as label and value pairs (Ansvarlig, Frist, …), stacked so they fit a side column and a phone alike.
export function DescriptionList({
  items,
}: {
  readonly items: readonly {
    readonly term: string
    readonly detail: ReactNode
  }[]
}) {
  return (
    <dl className="flex flex-col gap-3">
      {items.map((item) => (
        <div key={item.term} className="flex flex-col">
          <dt className="text-sm text-text-muted">{item.term}</dt>
          <dd className="m-0 min-w-0 font-medium">{item.detail}</dd>
        </div>
      ))}
    </dl>
  )
}
