/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type EmailChangeConfirmProps = {
  readonly appUrl: string
  readonly link: string
}

// To the new address (spec 0014, AC-10, AC-15): its link changes the sign in email.
export function EmailChangeConfirmEmail(props: EmailChangeConfirmProps) {
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_change_confirm_preview({}, locale)}
      paragraphs={paragraphsOf(m.email_change_confirm_body({}, locale))}
      button={m.email_change_confirm_button({}, locale)}
      link={props.link}
      footer={m.email_change_confirm_footer({}, locale)}
    />
  )
}

EmailChangeConfirmEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.email_change_confirm,
} satisfies EmailChangeConfirmProps

// The preview server needs a default export.
export default EmailChangeConfirmEmail
