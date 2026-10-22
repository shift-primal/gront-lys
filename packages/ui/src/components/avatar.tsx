import { cn } from '../lib/cn'

// 32px in rows, 44px as the account button, 56px on a person's card (spec 0032).
const sizes = {
  sm: 'size-8 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-14 text-lg',
} as const

// Initials in a circle outlined in the text colour. Decorative: the person's name always sits next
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
        'inline-flex shrink-0 items-center justify-center rounded-full border-(length:--w-outline) border-current font-semibold text-text',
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
