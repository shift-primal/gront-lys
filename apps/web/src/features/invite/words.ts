import type { InviteEmail } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'

// Words both invite lists use: the admin area's leader invite (spec 0008) and the people page
// (spec 0010). Dates show as nb-NO in Europe/Oslo.

const day = new Intl.DateTimeFormat('nb-NO', {
  dateStyle: 'medium',
  timeZone: 'Europe/Oslo',
})

export function whenText(at: Date): string {
  return day.format(at)
}

// What happened to the email carrying the live link (spec 0009, AC-14). Words only, never a
// provider code. `invite_superseded` never shows: by then the invite no longer points at that
// delivery.
export function inviteEmailWords(email: InviteEmail): string | undefined {
  switch (email.status) {
    case 'queued':
      return m.admin_invite_email_queued()
    case 'sent':
      return m.admin_invite_email_sent()
    case 'delivered':
      return m.admin_invite_email_delivered()
    case 'bounced':
      return m.admin_invite_email_bounced()
    case 'complained':
      return m.admin_invite_email_complained()
    case 'failed':
      if (email.failReason === 'transport_disabled') {
        return m.admin_invite_email_disabled()
      }
      return email.failReason === 'invite_superseded'
        ? undefined
        : m.admin_invite_email_failed()
  }
}
