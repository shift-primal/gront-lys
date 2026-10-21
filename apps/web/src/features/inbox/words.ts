import type {
  InboxAction,
  InboxBadge,
  InboxGroup,
  InboxReason,
} from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import { dayText, whenText } from '#/features/cases/labels'

// The words for an inbox item's group, badge and reason (spec 0007, AC-4, AC-5). Core decides
// which; these put them into Paraglide messages.

export const groupWords: Readonly<Record<InboxGroup, () => string>> = {
  forfalt: () => m.inbox_group_forfalt(),
  snart: () => m.inbox_group_snart(),
  kontroll: () => m.inbox_group_kontroll(),
  referat: () => m.inbox_group_referat(),
  skriv: () => m.inbox_group_skriv(),
  venter: () => m.inbox_group_venter(),
  invitert: () => m.inbox_group_invitert(),
  planlagt: () => m.inbox_group_planlagt(),
}

export const groupTones: Readonly<Record<InboxGroup, BadgeTone>> = {
  forfalt: 'danger',
  snart: 'warning',
  kontroll: 'info',
  referat: 'warning',
  skriv: 'warning',
  venter: 'info',
  invitert: 'info',
  planlagt: 'neutral',
}

export function groupCount(count: number): string {
  return count === 1
    ? m.inbox_group_count_one()
    : m.inbox_group_count({ count })
}

export function badgeWord(badge: InboxBadge): string {
  switch (badge.kind) {
    case 'overdue':
      return badge.days === 1
        ? m.badge_overdue_one()
        : m.badge_overdue({ days: badge.days })
    case 'due':
      return badge.today
        ? m.badge_due_today()
        : m.badge_due({ date: dayText(badge.dueOn) })
    case 'new':
      return m.badge_new()
    case 'handling':
      return m.badge_handling()
    case 'backfill':
      return m.tea_badge_backfill()
    case 'for_control':
      return m.badge_for_control()
    case 'planned':
      return m.badge_planned()
    case 'invited':
      return m.badge_invited()
    case 'confirm_minutes':
      return m.badge_confirm_minutes()
    case 'write':
      return m.badge_write()
  }
}

// `type` is the case's: a follow up is created, not reported, and waits to be started (spec
// 0019); a TEA deviation at "Kontroll i TEA" waits for the faglig leder's own check, whoever
// moved it there (spec 0021, AC-11).
export function reasonWords(
  reason: InboxReason,
  now: Date,
  type: string,
): string {
  // A meeting's own lines (spec 0020, AC-12) name its date, or ask for the receipt.
  if (reason.kind === 'invited') {
    return reason.dueOn
      ? m.inbox_reason_invited({ date: dayText(reason.dueOn) })
      : m.inbox_reason_invited_undated()
  }
  if (reason.kind === 'meeting_planned') {
    return reason.dueOn
      ? m.inbox_reason_meeting_planned({ date: dayText(reason.dueOn) })
      : m.inbox_reason_meeting_planned_undated()
  }
  if (reason.kind === 'confirm_minutes') return m.inbox_reason_confirm_minutes()
  // A hospitering's own lines (spec 0026, AC-6).
  if (reason.kind === 'hospitering_due') {
    return reason.dueOn
      ? m.inbox_reason_hospitering_due({ date: dayText(reason.dueOn) })
      : m.inbox_reason_hospitering_due_undated()
  }
  if (reason.kind === 'hospitering_planned') {
    return reason.dueOn
      ? m.inbox_reason_hospitering_planned({ date: dayText(reason.dueOn) })
      : m.inbox_reason_hospitering_planned_undated()
  }
  if (reason.kind === 'write_observation') {
    return m.inbox_reason_write_observation()
  }
  if (reason.kind === 'write_reflection')
    return m.inbox_reason_write_reflection()
  if (reason.kind === 'joint_closing') return m.inbox_reason_joint_closing()
  const when = whenText(reason.at, now)
  if (reason.kind === 'handling') return m.inbox_reason_handling({ when })
  if (reason.kind === 'for_control') {
    return type === 'tea_deviation'
      ? m.inbox_reason_for_control_tea({ when })
      : m.inbox_reason_for_control({ when })
  }
  const name = reason.reporterName
  if (reason.kind === 'new_mine' && type === 'follow_up') {
    return name
      ? m.inbox_reason_new_mine_follow_up({ name, when })
      : m.inbox_reason_new_mine_follow_up_unnamed({ when })
  }
  if (reason.kind === 'new_mine') {
    return name
      ? m.inbox_reason_new_mine({ name, when })
      : m.inbox_reason_new_mine_unnamed({ when })
  }
  return name
    ? m.inbox_reason_new_unowned({ name, when })
    : m.inbox_reason_new_unowned_unnamed({ when })
}

export function actionWord(action: InboxAction): string {
  switch (action) {
    case 'vurder':
      return m.inbox_action_vurder()
    case 'behandle':
      return m.inbox_action_behandle()
    case 'kontroller':
      return m.inbox_action_kontroller()
    case 'apne':
      return m.inbox_action_apne()
    case 'bekreft':
      return m.inbox_action_bekreft()
    case 'skriv':
      return m.inbox_action_skriv()
  }
}
