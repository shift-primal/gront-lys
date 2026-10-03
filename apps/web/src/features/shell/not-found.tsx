import { m } from '@gront-lys/i18n/messages'
import { PageHeader } from '@gront-lys/ui/page-header'
import { PageFrame } from './page-frame'

export function NotFound() {
  return (
    <PageFrame>
      <PageHeader title={m.not_found_title()} lead={m.not_found_lead()} />
    </PageFrame>
  )
}
