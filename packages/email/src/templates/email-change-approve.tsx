/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type EmailChangeApproveProps = {
  readonly appUrl: string
  readonly link: string
}

// To the current address first (spec 0014, AC-10, AC-15): approve the change. It names no new
// address, so a read of the old mailbox learns nothing about the new one.
export function EmailChangeApproveEmail(props: EmailChangeApproveProps) {
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_change_approve_preview({}, locale)}
      paragraphs={paragraphsOf(m.email_change_approve_body({}, locale))}
      button={m.email_change_approve_button({}, locale)}
      link={props.link}
      footer={m.email_change_approve_footer({}, locale)}
    />
  )
}

EmailChangeApproveEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.email_change_approve,
} satisfies EmailChangeApproveProps

// The preview server needs a default export.
export default EmailChangeApproveEmail
