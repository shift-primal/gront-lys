/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type CodeStepLockedProps = {
  readonly appUrl: string
  // The reset page, /glemt-passord.
  readonly link: string
}

// The warning that someone typed the right password but many wrong codes, so the code step
// locked (spec 0014, AC-3, AC-15). It names no one and no IP: only the way to a new password.
export function CodeStepLockedEmail(props: CodeStepLockedProps) {
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_code_step_locked_preview({}, locale)}
      paragraphs={paragraphsOf(m.email_code_step_locked_body({}, locale))}
      button={m.email_code_step_locked_button({}, locale)}
      link={props.link}
      footer={m.email_code_step_locked_footer({}, locale)}
    />
  )
}

CodeStepLockedEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.code_step_locked,
} satisfies CodeStepLockedProps

// The preview server needs a default export.
export default CodeStepLockedEmail
