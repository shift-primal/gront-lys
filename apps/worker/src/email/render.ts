import type { SendEmailPayload } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'

export type RenderedEmail = {
  readonly subject: string
  readonly text: string
  readonly html: string
}

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

// Plain text in bokmål, and the same text as minimal HTML. The email greets with no name: the
// payload holds no more than this.
export function renderEmail(payload: SendEmailPayload): RenderedEmail {
  switch (payload.template) {
    case 'password_reset': {
      const text = m.email_reset_body({ link: payload.fields.link })
      return {
        subject: m.email_reset_subject(),
        text,
        html: `<!doctype html><html lang="nb"><body><pre>${escapeHtml(text)}</pre></body></html>`,
      }
    }
  }
}
