import type { ReactNode } from 'react'

export type TimelineItem = {
  readonly id: string
  // "{when} · {who}", already formatted by the caller.
  readonly meta: string
  readonly text: ReactNode
}

// The history of a case, oldest first: a ring dot, a muted line with when and who, and what happened.
export function Timeline({
  items,
}: {
  readonly items: readonly TimelineItem[]
}) {
  return (
    <ol className="flex flex-col gap-4">
      {items.map((item) => (
        <li key={item.id} className="flex gap-3">
          <span
            aria-hidden
            className="mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-border-control bg-surface"
          />
          <div className="min-w-0">
            <p className="text-sm text-text-muted">{item.meta}</p>
            <div>{item.text}</div>
          </div>
        </li>
      ))}
    </ol>
  )
}
