import type { MemberRole, PersonState } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import {
  type RefusalOf,
  type RefusalWords,
  refusalWords,
} from '#/features/access/refusal-words'
import { inviteEmailWords, whenText } from '#/features/invite/words'
import type * as server from './server'

// The people page's words (spec 0010, AC-1): roles and states in bokmål, never a code, and the
// server's refusals. Dates show as nb-NO in Europe/Oslo.

export function roleWord(role: MemberRole): string {
  switch (role) {
    case 'faglig_leder':
      return m.people_role_faglig_leder()
    case 'deputy_lead':
      return m.people_role_deputy_lead()
    case 'teacher':
      return m.people_role_teacher()
    case 'office':
      return m.people_role_office()
  }
}

// The status column: the word, then for a waiting invite its expiry and email (AC-1, AC-6).
export function stateWords(state: PersonState): {
  readonly text: string
  readonly tone: BadgeTone
  readonly details: readonly string[]
} {
  switch (state.kind) {
    case 'active':
      return { text: m.people_status_active(), tone: 'ok', details: [] }
    case 'deactivated':
      return {
        text: m.people_status_deactivated(),
        tone: 'neutral',
        details: [],
      }
    case 'no_login':
      return { text: m.people_status_no_login(), tone: 'neutral', details: [] }
    case 'invited': {
      const expiry =
        state.expiry.kind === 'until'
          ? m.people_invite_expires({ date: whenText(state.expiry.at) })
          : m.people_invite_expired()
      const email = state.inviteEmail
        ? inviteEmailWords(state.inviteEmail)
        : undefined
      return {
        text: m.people_status_invited(),
        tone: state.expiry.kind === 'until' ? 'info' : 'warning',
        details: email ? [expiry, email] : [expiry],
      }
    }
  }
}

// Typed from the server functions, so a code without words fails to compile (issue 164).
const refusals: RefusalWords<RefusalOf<typeof server>> = {
  already_member: m.people_error_already_member,
  member_deactivated: m.people_error_deactivated,
  read_only: m.people_error_read_only,
  not_found: m.people_error_not_found,
  invalid_transition: m.people_error_invalid_transition,
  not_allowed: m.people_error_not_allowed,
  deputy_areas_open: m.people_error_deputy_areas_open,
  teacher_card_open: m.people_error_teacher_card_open,
  authorisations_open: m.people_error_authorisations_open,
  throttled: m.people_error_throttled,
  too_many_invites: m.people_error_too_many_invites,
  email_disabled: m.people_error_email_disabled,
  account_protected: m.people_error_account_protected,
  not_enabled: m.people_error_not_enabled,
}

// A refusal the server answered, as words; anything unknown gets the plain retry line.
export function refusalText(error: string): string {
  return (refusalWords<() => string>(refusals, error) ?? m.admin_failed)()
}
