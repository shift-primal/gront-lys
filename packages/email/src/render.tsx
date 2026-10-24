/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { render } from '@react-email/render'
import type { ReactElement } from 'react'
import { CodeStepLockedEmail } from './templates/code-step-locked.tsx'
import { EmailChangeApproveEmail } from './templates/email-change-approve.tsx'
import { EmailChangeConfirmEmail } from './templates/email-change-confirm.tsx'
import { LeaderInviteEmail } from './templates/leader-invite.tsx'
import {
  MemberInviteEmail,
  type MemberInviteRole,
} from './templates/member-invite.tsx'
import {
  NewCaseEmail,
  type NewCaseType,
  newCaseSubject,
} from './templates/new-case.tsx'
import { PasswordResetEmail } from './templates/password-reset.tsx'
import { TwoFactorResetEmail } from './templates/two-factor-reset.tsx'

const locale = { locale: 'nb' } as const

// What a `send_email` job carries besides the address (spec 0009, AC-3): the template and its
// own named fields. The same shape as the db payload, kept here so this package imports no db.
export type EmailPayload =
  | {
      readonly template: 'password_reset'
      readonly fields: { readonly link: string }
    }
  | {
      readonly template: 'leader_invite'
      readonly fields: { readonly schoolName: string }
    }
  | {
      readonly template: 'member_invite'
      readonly fields: {
        readonly schoolName: string
        readonly role: MemberInviteRole
      }
    }
  | {
      readonly template: 'two_factor_reset' | 'code_step_locked'
      readonly fields: Readonly<Record<string, never>>
    }
  | {
      readonly template: 'email_change_approve' | 'email_change_confirm'
      readonly fields: { readonly link: string }
    }
  | {
      readonly template: 'new_case'
      readonly fields: {
        readonly schoolName: string
        readonly slug: string
        readonly caseType: NewCaseType
        readonly reference: string
        readonly dueOn?: string | undefined
      }
    }

export type RenderOptions = {
  // The invite's link, which the worker made just now (AC-13), the sign in page for the two
  // factor notice, or the case for a new case notice (spec 0037, AC-6). Never a payload field.
  readonly link?: string
}

export type RenderedEmail = {
  readonly subject: string
  readonly html: string
  readonly text: string
}

// Both parts of one email, in bokmål (AC-2).
export async function renderEmail(
  payload: EmailPayload,
  options: RenderOptions,
): Promise<RenderedEmail> {
  const { subject, element } = compose(payload, options)
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ])
  return { subject, html, text }
}

function compose(
  payload: EmailPayload,
  options: RenderOptions,
): { readonly subject: string; readonly element: ReactElement } {
  switch (payload.template) {
    case 'password_reset':
      return {
        subject: m.email_reset_subject({}, locale),
        element: <PasswordResetEmail link={payload.fields.link} />,
      }
    case 'leader_invite': {
      if (!options.link)
        throw new Error('renderEmail: leader_invite needs a link')
      return {
        subject: m.email_invite_subject({}, locale),
        element: (
          <LeaderInviteEmail
            schoolName={payload.fields.schoolName}
            link={options.link}
          />
        ),
      }
    }
    case 'member_invite': {
      if (!options.link)
        throw new Error('renderEmail: member_invite needs a link')
      return {
        subject: m.email_invite_subject({}, locale),
        element: (
          <MemberInviteEmail
            schoolName={payload.fields.schoolName}
            role={payload.fields.role}
            link={options.link}
          />
        ),
      }
    }
    case 'two_factor_reset': {
      if (!options.link)
        throw new Error('renderEmail: two_factor_reset needs a link')
      return {
        subject: m.email_two_factor_reset_subject({}, locale),
        element: <TwoFactorResetEmail link={options.link} />,
      }
    }
    case 'code_step_locked': {
      if (!options.link)
        throw new Error('renderEmail: code_step_locked needs a link')
      return {
        subject: m.email_code_step_locked_subject({}, locale),
        element: <CodeStepLockedEmail link={options.link} />,
      }
    }
    case 'email_change_approve':
      return {
        subject: m.email_change_approve_subject({}, locale),
        element: <EmailChangeApproveEmail link={payload.fields.link} />,
      }
    case 'email_change_confirm':
      return {
        subject: m.email_change_confirm_subject({}, locale),
        element: <EmailChangeConfirmEmail link={payload.fields.link} />,
      }
    case 'new_case': {
      if (!options.link) throw new Error('renderEmail: new_case needs a link')
      const { schoolName, caseType, reference, dueOn } = payload.fields
      return {
        subject: newCaseSubject({ caseType, dueOn }),
        element: (
          <NewCaseEmail
            schoolName={schoolName}
            caseType={caseType}
            reference={reference}
            {...(dueOn !== undefined ? { dueOn } : {})}
            link={options.link}
          />
        ),
      }
    }
  }
}
