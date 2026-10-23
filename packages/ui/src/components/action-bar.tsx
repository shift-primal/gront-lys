import type { ReactNode } from 'react'

// A record's one main action (spec 0032, AC-17): below 1024px a bar fixed above the tab bar, raised
// with `--sh-bar`, so the next step is always in reach (the record keeps clear of it with
// `pb-actionbar`); from 1024px it sits inline under the route line.
export function ActionBar({ children }: { readonly children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-tabbar z-10 bg-surface px-gutter py-2.5 shadow-bar lg:static lg:bg-transparent lg:p-0 lg:shadow-none">
      {children}
    </div>
  )
}
