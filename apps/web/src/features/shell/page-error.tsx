import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { PageHeader } from '@gront-lys/ui/page-header'
import { useRouter } from '@tanstack/react-router'
import { useInAppShell } from './app-shell'
import { PageFrame } from './page-frame'

// Any route whose beforeLoad or loader throws, like a server function call with the network down.
// Inside a school the shell stays and this fills its main; elsewhere it brings its own frame.
// `invalidate` loads the page again and clears the error.
export function PageError() {
  const router = useRouter()
  const inShell = useInAppShell()
  const content = (
    <PageHeader
      title={m.page_error_title()}
      lead={m.page_error_lead()}
      actions={
        <Button onClick={() => router.invalidate()}>
          {m.page_error_retry()}
        </Button>
      }
    />
  )
  return inShell ? content : <PageFrame>{content}</PageFrame>
}
