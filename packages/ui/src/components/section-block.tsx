import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useState,
} from 'react'
import { ChevronRight } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

type FoldState = {
  // Open on load: the section for the current step (spec 0032, AC-17).
  readonly defaultOpen: boolean
  // Goes up each time something outside asks the block to open (a link to its anchor).
  readonly openSignal: number
}

const FoldContext = createContext<FoldState | undefined>(undefined)

// Inside a record, every block folds (spec 0032, AC-17); anywhere else it is a plain block.
export function SectionFold({
  defaultOpen,
  openSignal = 0,
  children,
}: {
  readonly defaultOpen: boolean
  readonly openSignal?: number
  readonly children: ReactNode
}) {
  return (
    <FoldContext value={{ defaultOpen, openSignal }}>{children}</FoldContext>
  )
}

// A group of facts on a record or a card (spec 0032): a hairline block edge to edge from the
// gutter, its title as the 13px capital label with one action (Endre) on the title line. Two
// blocks in a row share one line. Inside a `SectionFold` the title is a disclosure button
// (`aria-expanded`) and the body hides, never unmounts, so input being typed survives a fold. Once
// the button is used, the body opens and closes in `--motion-base`.
export function SectionBlock({
  title,
  titleId,
  action,
  unfold = false,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title' | 'className'> & {
  readonly title: ReactNode
  readonly titleId?: string
  readonly action?: ReactNode
  // Opens a folded block, for a section brought back with a draft (spec 0040, AC-2).
  readonly unfold?: boolean
  readonly children: ReactNode
}) {
  const fold = useContext(FoldContext)
  const ownId = useId()
  const headingId = titleId ?? ownId
  const bodyId = `${ownId}-body`
  const [open, setOpen] = useState(fold?.defaultOpen ?? true)
  const [used, setUsed] = useState(false)
  const signal = fold?.openSignal ?? 0
  useEffect(() => {
    if (signal > 0 || unfold) setOpen(true)
  }, [signal, unfold])
  const shown = fold === undefined || open
  return (
    <section
      aria-labelledby={headingId}
      data-edge
      className="-mx-gutter -mb-px min-w-0 border-y border-border bg-surface px-gutter text-text framed:sm:border-x"
      {...props}
    >
      <div className="flex min-h-14 items-center justify-between gap-3">
        <h2
          id={headingId}
          className="text-label font-bold uppercase tracking-label text-text-muted"
        >
          {fold ? (
            <button
              type="button"
              data-fold-toggle
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => {
                setUsed(true)
                setOpen(!open)
              }}
              className="-mx-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-2 text-start uppercase"
            >
              <Icon
                icon={ChevronRight}
                className={cn(
                  'transition-transform duration-(--motion-base) ease-ui',
                  open && 'rotate-90',
                )}
              />
              {title}
            </button>
          ) : (
            title
          )}
        </h2>
        {action && shown ? <div className="shrink-0">{action}</div> : null}
      </div>
      {/* An empty child (a live region waiting for its message) takes back its gap, so the
          block's foot matches its head. A list that ends the block runs to its foot, the block's
          own hairline closing it, so no empty strip sits under the last row. */}
      <div
        id={bodyId}
        hidden={!shown}
        className={cn(
          'flex flex-col gap-4 pb-5 *:empty:-mt-4 has-[>[data-rows]:last-child]:pb-0 [&>[data-rows]:last-child]:border-b-0',
          used && 'fold-body',
        )}
      >
        {children}
      </div>
    </section>
  )
}
