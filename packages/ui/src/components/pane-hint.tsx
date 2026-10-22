import type { ReactNode } from 'react'

// The right pane of the split view with nothing open (spec 0032, AC-16): one quiet line, centred.
export function PaneHint({ children }: { readonly children: ReactNode }) {
  return (
    <div className="grid h-full min-h-80 place-items-center px-gutter text-center text-text-muted">
      <p>{children}</p>
    </div>
  )
}
