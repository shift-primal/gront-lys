/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type TwoFactorResetProps = {
  readonly appUrl: string
  // The sign in page.
  readonly link: string
}

// The notice that a faglig leder or Grønt Lys support turned two factor off (spec 0014, AC-15).
// It names no one and carries no code: only the way back to sign in.
export function TwoFactorResetEmail(props: TwoFactorResetProps) {
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_two_factor_reset_preview({}, locale)}
      paragraphs={paragraphsOf(m.email_two_factor_reset_body({}, locale))}
      button={m.email_two_factor_reset_button({}, locale)}
      link={props.link}
      footer={m.email_two_factor_reset_footer({}, locale)}
    />
  )
}

TwoFactorResetEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.two_factor_reset,
} satisfies TwoFactorResetProps

// The preview server needs a default export.
export default TwoFactorResetEmail
