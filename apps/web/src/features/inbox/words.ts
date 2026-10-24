import type {
  InboxAction,
  InboxBadge,
  InboxReason,
} from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import { dayText, whenText } from '#/features/cases/labels'

// The words for an inbox item's badge and reason (spec 0007, AC-5). Core decides
// which; these put them into Paraglide messages.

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

// What a case in work asks for next, by kind and step, short enough for a row's one line on a phone
// (PRODUCT.md: each item with its reason and one next action). A step with no task of its own reads
// "Under behandling siden …".
const handlingTasks: Readonly<Record<string, () => string>> = {
  'deviation.handling': m.inbox_task_deviation_handling,
  'tea_deviation.investigating': m.inbox_task_tea_investigating,
  'tea_deviation.correcting': m.inbox_task_tea_correcting,
  'tea_deviation.notifying': m.inbox_task_tea_notifying,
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
  // The one fixing a TEA deviation in TSK (spec 0035, AC-5).
  if (reason.kind === 'tea_correct') return m.inbox_reason_tea_correct()
  if (reason.kind === 'handling') {
    const task = handlingTasks[`${type}.${reason.step}`]
    if (task) return task()
  }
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
