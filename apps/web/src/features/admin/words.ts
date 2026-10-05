import type {
  InviteEmail,
  LeaderState,
  SchoolStatus,
} from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'

// The admin area's words for statuses, the leader column and the server's refusals (spec 0008).
// Dates show as nb-NO in Europe/Oslo (AC-4).

const day = new Intl.DateTimeFormat('nb-NO', {
  dateStyle: 'medium',
  timeZone: 'Europe/Oslo',
})

// A stored `date` (`2026-10-04`) as a day, without moving it across a time zone.
export function dateText(isoDay: string): string {
  return day.format(new Date(`${isoDay}T12:00:00Z`))
}

export function whenText(at: Date): string {
  return day.format(at)
}

export function schoolStatusWord(status: SchoolStatus): {
  readonly text: string
  readonly tone: BadgeTone
} {
  if (status === 'active') return { text: m.admin_status_active(), tone: 'ok' }
  if (status === 'suspended') {
    return { text: m.admin_status_suspended(), tone: 'warning' }
  }
  return { text: m.admin_status_closed(), tone: 'neutral' }
}

// AC-4: "Aktiv" with the email, "Invitert" with the email and the expiry, or "Ingen faglig leder".
// A waiting invite also says what happened to its email (spec 0009, AC-14).
export function leaderWords(leader: LeaderState): {
  readonly label: string
  readonly email: string | undefined
  readonly detail: string | undefined
  readonly emailStatus: string | undefined
} {
  if (leader.kind === 'active') {
    return {
      label: m.admin_leader_active(),
      email: leader.email,
      detail: undefined,
      emailStatus: undefined,
    }
  }
  if (leader.kind === 'invited') {
    const { expiry } = leader
    return {
      label: m.admin_leader_invited(),
      email: leader.email,
      detail:
        expiry.kind === 'until'
          ? m.admin_leader_expires({ date: whenText(expiry.at) })
          : expiry.kind === 'expired'
            ? m.admin_leader_expired()
            : undefined,
      emailStatus: leader.inviteEmail
        ? inviteEmailWords(leader.inviteEmail)
        : undefined,
    }
  }
  return {
    label: m.admin_leader_none(),
    email: undefined,
    detail: undefined,
    emailStatus: undefined,
  }
}

// Words only, never a provider code. `invite_superseded` never shows: by then the invite no
// longer points at that delivery.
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

const refusals: Readonly<Record<string, () => string>> = {
  invalid_org_number: m.school_error_org_number,
  invalid_slug: m.school_error_slug,
  slug_taken: m.school_error_slug_taken,
  date_in_future: m.dpa_error_future,
  stale: m.dpa_stale,
  invalid_transition: m.dpa_stale,
  school_closed: m.school_closed,
  dpa_missing: m.leader_error_dpa_missing,
  faglig_leder_taken: m.leader_error_taken,
  faglig_leder_invite_pending: m.leader_error_pending,
  already_member: m.leader_error_already_member,
  confirm_mismatch: m.school_close_mismatch,
}

// A refusal the server answered as words; anything unknown gets the plain retry line.
export function refusalText(error: string): string {
  return (refusals[error] ?? m.admin_failed)()
}

// Refusals that mean the school changed after the page loaded it. The page loads it again, so
// these words say what changed rather than asking for a reload.
const changes: Readonly<Record<string, () => string>> = {
  stale: m.school_changed_reloaded,
  invalid_transition: m.school_changed_reloaded,
  school_closed: m.school_closed,
}

// The words for a refusal that needs the page loaded again, or undefined for any other.
export function changedText(error: string): string | undefined {
  return changes[error]?.()
}
