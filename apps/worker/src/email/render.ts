import type { SendEmailPayload } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import type { EmailMessage } from './transport.ts'

// Plain text in bokmål. The email greets with no name: the payload holds no more than this.
export function renderEmail(payload: SendEmailPayload): EmailMessage {
  switch (payload.template) {
    case 'password_reset':
      return {
        to: payload.to,
        subject: m.email_reset_subject(),
        text: m.email_reset_body({ link: payload.link }),
      }
  }
}
