import { m } from '@gront-lys/i18n/messages'
import { Button } from '@gront-lys/ui/button'
import { PageHeader } from '@gront-lys/ui/page-header'
import * as Sentry from '@sentry/tanstackstart-react'
import { type ErrorComponentProps, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useInAppShell } from './app-shell'
import { PageFrame } from './page-frame'

// Any route whose beforeLoad or loader throws, like a server function call with the network down.
// Inside a school the shell stays and this fills its main; elsewhere it brings its own frame.
// `invalidate` loads the page again and clears the error. Offline it asks the person to check the
// network; anything else goes to Sentry (a stack trace only, `scrubSentry`) and says so plainly
// (issue 164).
export function PageError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const inShell = useInAppShell()
  const offline = typeof navigator !== 'undefined' && !navigator.onLine
  useEffect(() => {
    if (!offline) Sentry.captureException(error)
  }, [error, offline])
  const content = (
    <PageHeader
      title={m.page_error_title()}
      lead={offline ? m.page_error_lead() : m.page_error_lead_failed()}
      actions={
        <Button onClick={() => router.invalidate()}>
          {m.page_error_retry()}
        </Button>
      }
    />
  )
  return inShell ? content : <PageFrame>{content}</PageFrame>
}
