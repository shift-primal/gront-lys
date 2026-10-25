import { createContext, type ReactNode, useContext } from 'react'

// Every fixed word a component needs. packages/ui holds no text of its own;
// apps/web fills this once from the Paraglide messages (spec 0005, AC-11).
export type UiStrings = {
  readonly required: string
  readonly close: string
  readonly loading: string
  readonly notifications: string
  readonly edit: string
  readonly save: string
  readonly cancel: string
  readonly saved: string
  // A save that threw (no network): the section stays in edit with this line.
  readonly saveFailed: string
  readonly seeChanges: string
  readonly keepMine: string
  readonly conflict: string
  // A section that opened with a draft brought back (spec 0040, AC-2).
  readonly restored: string
  readonly showPassword: string
}

const UiStringsContext = createContext<UiStrings | undefined>(undefined)

export function UiStringsProvider({
  strings,
  children,
}: {
  readonly strings: UiStrings
  readonly children: ReactNode
}) {
  return <UiStringsContext value={strings}>{children}</UiStringsContext>
}

export function useUiStrings(): UiStrings {
  const strings = useContext(UiStringsContext)
  if (!strings) {
    throw new Error('useUiStrings needs a UiStringsProvider above it')
  }
  return strings
}
