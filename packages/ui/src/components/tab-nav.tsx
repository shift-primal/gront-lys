import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

// Tabs that are pages: links in a named `nav`, the current one marked `aria-current="page"` by the
// router, so the back button and a reload keep the tab (spec 0022). Looks like `TabsTab`: the
// current tab has a 3px line under it in the main colour and bold type, never colour alone. For tabs inside one
// page, use `Tabs`. The row scrolls sideways, which clips anything drawn outside it, so the focus
// ring is drawn inside the tab and the line sits on the row's hairline, never over it: a tab that
// reached past the row would give it a vertical scrollbar too.
export const tabLinkStyles =
  'inline-flex min-h-control shrink-0 items-center gap-2 border-b-3 border-transparent px-4 text-base font-medium text-text-muted no-underline transition-colors duration-(--motion-fast) ease-ui visited:text-text-muted hover:bg-hover hover:text-text focus-visible:-outline-offset-4 aria-[current=page]:border-primary aria-[current=page]:font-bold aria-[current=page]:text-text'

// The nav needs an accessible name, so TypeScript asks for one.
export function TabNav({
  label,
  className,
  children,
  ...props
}: Omit<ComponentProps<'nav'>, 'aria-label'> & { readonly label: string }) {
  return (
    <nav aria-label={label} {...props}>
      <div
        className={cn(
          'flex max-w-full overflow-x-auto overflow-y-hidden border-b border-border',
          className,
        )}
      >
        {children}
      </div>
    </nav>
  )
}

// The number beside a tab's name (spec 0022, AC-9). Hidden from screen readers; the link's
// `aria-label` carries the count in words.
export function TabCount({ children }: { readonly children: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-badge bg-danger px-1.5 text-xs font-bold tabular-nums text-on-danger"
    >
      {children}
    </span>
  )
}
