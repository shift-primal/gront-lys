import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from 'react'
import { ReportDialog } from '#/features/support/report-dialog'

const OpenReport = createContext<(() => void) | undefined>(undefined)

// "Meld fra om et problem" (spec 0031) opens from the account menu, the sidebar's Konto group and
// Meny (spec 0032, AC-5, AC-6), so the shell holds the one dialog and each entry opens it.
export function ReportProblemProvider({
  schoolSlug,
  children,
}: {
  readonly schoolSlug?: string
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const openReport = useCallback(() => setOpen(true), [])
  return (
    <OpenReport value={openReport}>
      {children}
      <ReportDialog
        open={open}
        onOpenChange={setOpen}
        schoolSlug={schoolSlug}
      />
    </OpenReport>
  )
}

export function useReportProblem(): () => void {
  const openReport = useContext(OpenReport)
  if (!openReport) {
    throw new Error('useReportProblem needs a ReportProblemProvider above it')
  }
  return openReport
}
