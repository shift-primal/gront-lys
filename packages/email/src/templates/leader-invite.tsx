/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type LeaderInviteProps = {
  readonly appUrl: string
  readonly schoolName: string
  // Made by the worker right before sending (spec 0009, AC-13), never a field of the job.
  readonly link: string
}

// The first faglig leder's invite (spec 0008, spec 0009). It names the school, never a person.
export function LeaderInviteEmail(props: LeaderInviteProps) {
  const school = { schoolName: props.schoolName }
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_invite_preview(school, locale)}
      paragraphs={paragraphsOf(m.email_invite_body(school, locale))}
      button={m.email_invite_button({}, locale)}
      link={props.link}
      note={m.email_invite_expiry({}, locale)}
      footer={m.email_invite_footer({}, locale)}
    />
  )
}

LeaderInviteEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.leader_invite,
} satisfies LeaderInviteProps

// The preview server needs a default export.
export default LeaderInviteEmail
