import { useRender } from '@base-ui/react/use-render'
import {
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { cn } from '../lib/cn'

// The one list pattern (spec 0032, AC-11): rows edge to edge with hairlines between them. The list
// bleeds out of the page gutter, so it must sit straight in a column padded by the gutter; inside
// something that already runs edge to edge (a `Fold`), `nested` keeps it in place with a line on top.
export function ListRows({
  nested = false,
  ...props
}: Omit<ComponentProps<'ul'>, 'className'> & { readonly nested?: boolean }) {
  return (
    <ul
      data-rows
      className={cn(
        'divide-y divide-border border-border bg-surface',
        nested ? 'border-t' : '-mx-gutter border-y framed:sm:border-x',
      )}
      {...props}
    />
  )
}

const rowStyles =
  'flex min-h-row w-full items-center gap-3 px-gutter py-3 text-start text-text no-underline'

const actionStyles =
  'cursor-pointer transition-colors duration-(--motion-fast) ease-ui hover:bg-hover active:relative active:z-1 active:bg-hover active:shadow-raised focus-visible:-outline-offset-4'

// One row: a leading slot (kind badge or avatar), a title on one line (two below 768px, where the
// countdown leaves it little room), a muted second line, an optional `detail` that wraps for a
// fact too long for that one line (an invite's expiry), and a
// trailing slot (countdown, status, chevron or one button). A row that opens something is one link:
// pass the link element as `render` (the router's `Link`) or `onClick` for a button. Its name comes
// from its content, so it always holds the visible text (WCAG 2.5.3): `reference` read before the
// title in its stored form ("TEA-3"; the badge is hidden), the title, the second line, and the
// trailing slot's words (a Countdown reads its own line). `selected` marks
// the record open beside the list. `leaving` folds the row away (the list drops it after
// `--motion-slow`) and makes it `inert`, so it leaves the tab order and the accessibility tree at once.
export function ListRow({
  render,
  onClick,
  reference,
  lead,
  title,
  meta,
  detail,
  trail,
  selected = false,
  leaving = false,
}: {
  readonly render?: ReactElement
  readonly onClick?: () => void
  readonly reference?: string
  readonly lead?: ReactNode
  readonly title: ReactNode
  readonly meta?: ReactNode
  readonly detail?: ReactNode
  readonly trail?: ReactNode
  readonly selected?: boolean
  readonly leaving?: boolean
}) {
  const content = (
    <>
      {lead ? (
        <span className="flex w-13 shrink-0 justify-center">{lead}</span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold leading-tight md:line-clamp-1">
          {reference ? (
            <span className="sr-only">{`${reference}: `}</span>
          ) : null}
          {title}
        </span>
        {meta ? (
          <span className="mt-0.5 block truncate text-sm text-text-muted">
            {meta}
          </span>
        ) : null}
        {detail ? (
          <span className="mt-0.5 block text-sm text-text-muted">{detail}</span>
        ) : null}
      </span>
      {trail ? <span className="shrink-0">{trail}</span> : null}
    </>
  )
  const interactive = render !== undefined || onClick !== undefined
  const element = useRender({
    render: render ?? <button type="button" />,
    enabled: interactive,
    props: {
      'data-list-row': '',
      'aria-current': selected ? ('page' as const) : undefined,
      onClick,
      className: cn(
        rowStyles,
        actionStyles,
        // Sunk to the page's ground, the level the open record sits on beside the list.
        selected && 'bg-bg hover:bg-bg inset-ring-2 inset-ring-primary',
      ),
      children: content,
    },
  })
  return (
    <li
      className="row-fold"
      data-leaving={leaving || undefined}
      inert={leaving || undefined}
    >
      <div className="min-h-0 overflow-hidden">
        {interactive ? element : <div className={rowStyles}>{content}</div>}
      </div>
    </li>
  )
}

// How long a leaving row takes to fold: `--motion-slow`, or nothing under reduced motion.
function foldMs(): number {
  if (typeof window === 'undefined') return 0
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--motion-slow')
    .trim()
  const ms = Number.parseFloat(value)
  return Number.isFinite(ms)
    ? value.endsWith('s') && !value.endsWith('ms')
      ? ms * 1000
      : ms
    : 0
}

// A row that leaves the list after an action folds away (spec 0032, AC-21): when a key drops out of
// `rows` (after `router.invalidate()`), the list keeps its last row, marked `leaving`, for
// `--motion-slow` in its old place, then drops it. `scope` names what the rows are a list of (the
// filters): when it changes, the old rows left because the list changed, not because of an action,
// so they go at once instead of folding beside the new ones.
export function useLeavingRows<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  scope = '',
): readonly {
  readonly row: T
  readonly key: string
  readonly leaving: boolean
}[] {
  const [gone, setGone] = useState<
    ReadonlyMap<string, { row: T; index: number; scope: string }>
  >(() => new Map())
  const previous = useRef({ rows, scope })
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending) clearTimeout(timer)
    }
  }, [])
  useEffect(() => {
    const before = previous.current
    previous.current = { rows, scope }
    if (before.scope !== scope) return
    const now = new Set(rows.map(keyOf))
    const left = before.rows
      .map((row, index) => ({ row, index, key: keyOf(row) }))
      .filter((r) => !now.has(r.key))
    if (left.length === 0) return
    const ms = foldMs()
    if (ms === 0) return
    setGone((current) => {
      const next = new Map(current)
      for (const r of left)
        next.set(r.key, { row: r.row, index: r.index, scope })
      return next
    })
    // Not cleared when the rows change again: each leaving row still drops after its fold.
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setGone((current) => {
        const next = new Map(current)
        for (const r of left) next.delete(r.key)
        return next
      })
    }, ms)
    timers.current.add(timer)
  }, [rows, keyOf, scope])
  const shown = rows.map((row) => ({ row, key: keyOf(row), leaving: false }))
  for (const [key, entry] of gone) {
    // A row still folding from the list before a filter change is not shown in the new one.
    if (entry.scope !== scope) continue
    if (shown.some((s) => s.key === key)) continue
    shown.splice(Math.min(entry.index, shown.length), 0, {
      row: entry.row,
      key,
      leaving: true,
    })
  }
  return shown
}
