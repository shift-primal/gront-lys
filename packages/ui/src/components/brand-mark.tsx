import { cn } from '../lib/cn'

// The Grønt Lys mark, option A "Én linse" (spec 0032, AC-4): a dark tile with one lit green lens.
// Decorative: the wordmark beside it carries the name, so it is hidden from screen readers.
export function BrandMark({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden
      data-brand-mark
      className={cn(
        'inline-grid size-mark shrink-0 place-items-center rounded-mark border border-head-border bg-mark-tile',
        className,
      )}
    >
      <span className="lens-glow size-3 rounded-full bg-lens" />
    </span>
  )
}
