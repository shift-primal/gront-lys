/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { Layout, paragraphsOf } from '../layout.tsx'
import { previewAppUrl, previewData } from '../preview-data.ts'

const locale = { locale: 'nb' } as const

export type MemberInviteRole = 'teacher' | 'deputy_lead' | 'office'

export type MemberInviteProps = {
  readonly appUrl: string
  readonly schoolName: string
  readonly role: MemberInviteRole
  // Made by the worker right before sending (spec 0009, AC-13), never a field of the job.
  readonly link: string
}

const roleWords: Readonly<Record<MemberInviteRole, () => string>> = {
  teacher: () => m.invite_role_teacher({}, locale),
  deputy_lead: () => m.invite_role_deputy_lead({}, locale),
  office: () => m.invite_role_office({}, locale),
}

// A teacher, deputy or office invite from the school's faglig leder (spec 0010, AC-7). It names
// the school and the role, never a person; otherwise it is the leader invite.
export function MemberInviteEmail(props: MemberInviteProps) {
  const words = { schoolName: props.schoolName, role: roleWords[props.role]() }
  return (
    <Layout
      appUrl={props.appUrl}
      preview={m.email_member_invite_preview(words, locale)}
      paragraphs={paragraphsOf(m.email_member_invite_body(words, locale))}
      button={m.email_invite_button({}, locale)}
      link={props.link}
      note={m.email_invite_expiry({}, locale)}
      footer={m.email_invite_footer({}, locale)}
    />
  )
}

MemberInviteEmail.PreviewProps = {
  appUrl: previewAppUrl,
  ...previewData.member_invite,
} satisfies MemberInviteProps

// The preview server needs a default export.
export default MemberInviteEmail
