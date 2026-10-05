/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type PasswordResetProps = {
  readonly appUrl: string
  readonly link: string
}

// The reset email (spec 0006, spec 0009). It greets with no name: it takes the link only.
export function PasswordResetEmail(props: PasswordResetProps) {
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_reset_preview({}, locale)}
      paragraphs={paragraphsOf(m.email_reset_body({}, locale))}
      button={m.email_reset_button({}, locale)}
      link={props.link}
      footer={m.email_reset_footer({}, locale)}
    />
  )
}

PasswordResetEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.password_reset,
} satisfies PasswordResetProps

// The preview server needs a default export.
export default PasswordResetEmail
