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
        className="h-full min-h-4 w-full animate-pulse rounded-control bg-disabled-bg"
      />
    </div>
  )
}
