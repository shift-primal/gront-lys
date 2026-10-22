import type { ReactNode } from 'react'

// `main` points at this id with aria-labelledby, so every page names itself.
export const PAGE_TITLE_ID = 'page-title'

export function PageHeader({
  title,
  lead,
  actions,
}: {
  readonly title: string
  readonly lead?: string
  readonly actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-text">
        <h1
          id={PAGE_TITLE_ID}
          className="text-2xl font-semibold tracking-heading"
        >
          {title}
        </h1>
        {lead ? <p className="mt-2 text-text-muted">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}
