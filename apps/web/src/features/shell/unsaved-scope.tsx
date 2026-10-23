import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
} from 'react'
import { UnsavedGuard } from './unsaved-guard'

type Report = (id: string, dirty: boolean) => void

const ScopeContext = createContext<Report | undefined>(undefined)

// One leave check for a whole record (spec 0032, AC-16): every section inside reports whether it
// holds unsaved input, and one blocker asks once before another row, another page or a reload.
// A filter change on the list beside it only changes the search, and the record stays as it is.
export function UnsavedScope({ children }: { readonly children: ReactNode }) {
  const [dirty, setDirty] = useState<ReadonlySet<string>>(() => new Set())
  // Stable, so a section's report runs only when its own dirty state changes.
  const report: Report = useCallback(
    (id, isDirty) =>
      setDirty((current) => {
        if (current.has(id) === isDirty) return current
        const next = new Set(current)
        if (isDirty) next.add(id)
        else next.delete(id)
        return next
      }),
    [],
  )
  return (
    <ScopeContext value={report}>
      {children}
      <UnsavedGuard when={dirty.size > 0} allowSearchChange />
    </ScopeContext>
  )
}

// A section's unsaved input: told to the record's scope when there is one, else its own guard.
export function UnsavedReport({ dirty }: { readonly dirty: boolean }) {
  const report = useContext(ScopeContext)
  const id = useId()
  useEffect(() => {
    if (!report) return
    report(id, dirty)
    return () => report(id, false)
  }, [report, id, dirty])
  return report ? null : <UnsavedGuard when={dirty} />
}
