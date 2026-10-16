import type { LeaderState, SchoolStatus } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { inviteEmailWords, whenText } from '#/features/invite/words'

// The admin area's words for statuses, the leader column and the server's refusals (spec 0008).
// Dates show as nb-NO in Europe/Oslo (AC-4).

// A stored `date` (`2026-10-04`) as a day, without moving it across a time zone.
export function dateText(isoDay: string): string {
  return whenText(new Date(`${isoDay}T12:00:00Z`))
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

const refusals: Readonly<Record<string, () => string>> = {
  is_admin: m.admin_error_is_admin,
  not_enabled: m.admin_error_not_enabled,
  no_leader: m.admin_error_no_leader,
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
