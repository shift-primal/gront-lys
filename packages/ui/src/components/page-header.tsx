import type { ReactNode } from 'react'

// `main` points at this id with aria-labelledby, so every page names itself.
export const PAGE_TITLE_ID = 'page-title'

// `level` 2 is a list beside an open record (spec 0032, AC-16): the record holds the page's `h1`.
// `size="public"` is the larger title of the public pages, the one place `--fs-3xl` appears.
export function PageHeader({
  title,
  lead,
  actions,
  level = 1,
  size = 'page',
}: {
  readonly title: string
  readonly lead?: string
  readonly actions?: ReactNode
  readonly level?: 1 | 2
  readonly size?: 'page' | 'public'
}) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-text">
        <Heading
          id={level === 1 ? PAGE_TITLE_ID : undefined}
          className={
            size === 'public'
              ? 'text-3xl font-bold tracking-heading'
              : 'text-2xl font-semibold tracking-heading'
          }
        >
          {title}
        </Heading>
        {lead ? (
          <p
            className={
              size === 'public'
                ? 'mt-3 text-lg text-text-muted'
                : 'mt-2 text-text-muted'
            }
          >
            {lead}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}
