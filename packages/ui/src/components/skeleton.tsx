import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'

// A grey block that stands in for content that is on its way. It announces "Laster" once, to screen readers only.
export function Skeleton({ className }: { readonly className?: string }) {
  const { loading } = useUiStrings()
  return (
    <div role="status" className={cn('min-w-0', className)}>
      <span className="sr-only">{loading}</span>
      <div
        aria-hidden="true"
        className="h-full min-h-4 w-full rounded-control bg-disabled-bg motion-safe:animate-pulse"
      />
    </div>
  )
}

// Three rows shaped like real list rows, for a route or a list that takes more than 300ms
// (spec 0032, AC-22). Says "Laster" once and does not move under reduced motion.
export function SkeletonRows({ count = 3 }: { readonly count?: number }) {
  const { loading } = useUiStrings()
  return (
    <div role="status" className="-mx-gutter">
      <span className="sr-only">{loading}</span>
      <ul
        aria-hidden="true"
        className="divide-y divide-border border-y border-border bg-surface"
      >
        {Array.from({ length: count }, (_, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders with no identity
            key={i}
            className="flex min-h-row items-center gap-3 px-gutter py-3"
          >
            <span className="h-7.5 w-13 shrink-0 rounded-badge bg-disabled-bg motion-safe:animate-pulse" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="h-4 w-3/5 rounded-badge bg-disabled-bg motion-safe:animate-pulse" />
              <span className="h-3 w-2/5 rounded-badge bg-disabled-bg motion-safe:animate-pulse" />
            </span>
            <span className="h-6 w-10 shrink-0 rounded-badge bg-disabled-bg motion-safe:animate-pulse" />
          </li>
        ))}
      </ul>
    </div>
  )
}
