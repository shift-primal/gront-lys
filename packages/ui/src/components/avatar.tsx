import { cn } from '../lib/cn'

// 28px in rows, 36px in the 44px account button, 48px on a person's card (spec 0032). The initials
// fill about two fifths of the circle.
const sizes = {
  sm: 'size-7 text-xs',
  md: 'size-9 text-sm',
  lg: 'size-12 text-lg',
} as const

// Initials in a circle outlined in the text colour. The outline is an inset ring, not a border: a
// border of 1.5px snaps to whole pixels and draws an uneven circle, a ring stays smooth. Forced
// colors drop the ring, so a border stands in there. Decorative: the person's name always sits next
// to it, so it is hidden from screen readers.
export function Avatar({
  initials,
  size = 'md',
  className,
}: {
  readonly initials: string
  readonly size?: keyof typeof sizes
  readonly className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-text inset-ring-(length:--w-outline) inset-ring-current forced-colors:border',
        sizes[size],
        className,
      )}
    >
      {initials}
    </span>
  )
}

// The initials of a name: the first letter of the first and the last word.
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]?.[0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}
