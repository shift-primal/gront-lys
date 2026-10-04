/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { m } from '@gront-lys/i18n/messages'
import { render } from '@react-email/render'
import type { ReactElement } from 'react'
import { PasswordResetEmail } from './templates/password-reset.tsx'

const locale = { locale: 'nb' } as const

// What a `send_email` job carries besides the address (spec 0009, AC-3): the template and its
// own named fields. The same shape as the db payload, kept here so this package imports no db.
export type EmailPayload = {
  readonly template: 'password_reset'
  readonly fields: { readonly link: string }
}

export type RenderedEmail = {
  readonly subject: string
  readonly html: string
  readonly text: string
}

// Both parts of one email, in bokmål (AC-2).
export async function renderEmail(
  payload: EmailPayload,
  options: { readonly appUrl: string },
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
  options: { readonly appUrl: string },
): { readonly subject: string; readonly element: ReactElement } {
  switch (payload.template) {
    case 'password_reset':
      return {
        subject: m.email_reset_subject({}, locale),
        element: (
          <PasswordResetEmail
            appUrl={options.appUrl}
            link={payload.fields.link}
          />
        ),
      }
  }
}
