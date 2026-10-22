import type { ReactNode } from 'react'

// `main` points at this id with aria-labelledby, so every page names itself.
export const PAGE_TITLE_ID = 'page-title'

// `level` 2 is a list beside an open record (spec 0032, AC-16): the record holds the page's `h1`.
export function PageHeader({
  title,
  lead,
  actions,
  level = 1,
}: {
  readonly title: string
  readonly lead?: string
  readonly actions?: ReactNode
  readonly level?: 1 | 2
}) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-text">
        <Heading
          id={level === 1 ? PAGE_TITLE_ID : undefined}
          className="text-2xl font-semibold tracking-heading"
        >
          {title}
        </Heading>
        {lead ? <p className="mt-2 text-text-muted">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}
