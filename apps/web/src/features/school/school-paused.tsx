import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { PageFrame } from '#/features/shell/page-frame'

// A suspended school: the member may not enter, and is told so plainly (spec 0006, AC-13).
export function SchoolPaused() {
  return (
    <PageFrame signedIn>
      <PageHeader
        title={m.school_paused_title()}
        lead={m.school_paused_lead()}
      />
    </PageFrame>
  )
}
