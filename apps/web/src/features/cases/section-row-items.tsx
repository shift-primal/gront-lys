import type { ReactNode } from 'react'
import type { SectionRow } from './section-rows'

// A section's rows as the page's description list shows them: free text kept as written,
// wrapping long words (spec 0036, AC-13 shares the rows with the printout).
export function rowItems(
  rows: readonly SectionRow[],
): { readonly term: string; readonly detail: ReactNode }[] {
  return rows.map((row) => ({
    term: row.term,
    detail: row.prose ? (
      <span className="whitespace-pre-wrap break-words font-normal">
        {row.detail}
      </span>
    ) : (
      row.detail
    ),
  }))
}
