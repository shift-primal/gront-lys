import { type ReactNode, useEffect, useId, useState } from 'react'
import { ChevronRight } from '../icons'
import { cn } from '../lib/cn'
import { Icon } from './icon'

// "Flere detaljer" (spec 0032, AC-20): in a create form, every optional field sits behind this one
// fold, closed on load. It opens by itself when one of its fields has a value or an error
// (`forceOpen`), and the person may close it again. The fields stay mounted while it is closed, so
// nothing typed is lost. Once the button is used, the body opens and closes in `--motion-base`.
export function FieldMore({
  label,
  note,
  forceOpen = false,
  children,
}: {
  readonly label: string
  // A muted word after the label ("valgfritt").
  readonly note?: string
  readonly forceOpen?: boolean
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(forceOpen)
  const [used, setUsed] = useState(false)
  const bodyId = useId()
  useEffect(() => {
    if (forceOpen) setOpen(true)
  }, [forceOpen])
  return (
    <div className="border-t border-border">
      <button
        type="button"
        data-fold-toggle
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setUsed(true)
          setOpen(!open)
        }}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-control text-start font-semibold"
      >
        <Icon
          icon={ChevronRight}
          className={cn(
            'text-text-muted transition-transform duration-(--motion-base) ease-ui',
            open && 'rotate-90',
          )}
        />
        {label}
        {note ? (
          <span className="text-sm font-medium text-text-muted">{note}</span>
        ) : null}
      </button>
      <div
        id={bodyId}
        hidden={!open}
        className={cn('flex flex-col gap-6 pt-1', used && 'fold-body')}
      >
        {children}
      </div>
    </div>
  )
}
