import { type Severity, severities } from '@gront-lys/core/cases'
import type { CaseBadge } from '@gront-lys/core/inbox'
import { m } from '@gront-lys/i18n/messages'
import { badgeWord } from '#/features/inbox/words'
import type { CaseMove, CasePageData, TimelineLine } from './actions'
import {
  categoryLabel,
  createdLine,
  dayText,
  entryAddedLabels,
  sectionSavedLabels,
  severityLabel,
  startLabel,
  stepLabel,
  typeLabel,
} from './labels'

// The words of the case page (spec 0007, AC-9, AC-10): who did what on the timeline, the status
// badge, "Neste steg", and the label of each move.

function asSeverity(value: string | undefined): Severity | undefined {
  return severities.find((s) => s === value)
}

export function memberName(
  names: CasePageData['names'],
  memberId: string | undefined,
): string {
  return (memberId && names[memberId]) || m.case_member_former()
}

export function actorName(
  actor: TimelineLine['actor'],
  names: CasePageData['names'],
): string {
  if (actor.kind === 'member') return memberName(names, actor.memberId)
  return actor.kind === 'masked' ? m.case_actor_masked() : m.case_actor_system()
}

export function eventWords(
  line: TimelineLine,
  type: string,
  names: CasePageData['names'],
): string {
  if (line.redacted) return m.case_event_redacted()
  // A reason the viewer may not read shows as "Begrunnelse skjult" (spec 0021, AC-13).
  const reason = line.reasonHidden
    ? m.case_reason_hidden()
    : (line.reason ?? '')
  const due = (day: string | undefined) =>
    day ? dayText(day) : m.case_fact_due_none()
  switch (line.kind) {
    case 'created':
      return createdLine(type)
    case 'section_saved':
      return (
        sectionSavedLabels[`${type}.${line.sectionKey}`]?.() ??
        m.case_event_section_saved()
      )
    case 'entry_added':
      return (
        entryAddedLabels[`${type}.${line.sectionKey}`]?.() ??
        m.case_event_other()
      )
    case 'entry_shared':
      return m.case_event_entry_shared()
    case 'entry_unshared':
      return m.case_event_entry_unshared()
    case 'person_added': {
      const name = memberName(names, line.memberId)
      if (line.role === 'affected') {
        return m.case_event_person_added_affected({ name })
      }
      if (line.role === 'controller') {
        return m.case_event_person_added_controller({ name })
      }
      return line.role === 'reporter'
        ? m.case_event_person_added_reporter({ name })
        : m.case_event_person_added({ name })
    }
    case 'person_removed': {
      const name = memberName(names, line.memberId)
      if (line.role === 'controller') {
        return m.case_event_person_removed_controller({ name })
      }
      return line.role === 'affected'
        ? m.case_event_person_removed_affected({ name })
        : m.case_event_person_removed({ name })
    }
    case 'step_changed': {
      // "Send tilbake" out of a follow up's control says what must be done (spec 0019, AC-6).
      if (type === 'follow_up' && line.from === 'for_control') {
        return m.case_event_follow_up_sent_back({ reason })
      }
      const step = stepLabel(type, line.to ?? '')
      return line.reason || line.reasonHidden
        ? m.case_event_step_changed_reason({ step, reason })
        : m.case_event_step_changed({ step })
    }
    case 'closed':
      return type === 'follow_up' && line.from === 'for_control'
        ? m.case_event_follow_up_approved()
        : m.case_event_closed()
    case 'cancelled':
      return type === 'meeting'
        ? m.case_event_cancelled_meeting({ reason })
        : type === 'hospitering'
          ? m.case_event_cancelled_hospitering({ reason })
          : m.case_event_cancelled({ reason })
    case 'reopened':
      return m.case_event_reopened({ reason })
    case 'note_added':
      return m.case_event_note({ text: line.text ?? '' })
    case 'severity_changed':
      return m.case_event_severity_changed({
        from: severityLabel(asSeverity(line.from)),
        to: severityLabel(asSeverity(line.to)),
      })
    case 'category_changed':
      return m.case_event_category_changed({
        from: categoryLabel(type, line.from),
        to: categoryLabel(type, line.to),
      })
    case 'owner_changed':
      return m.case_event_owner_changed({ name: memberName(names, line.to) })
    // A due date core derived (spec 0021, AC-5) says where it came from, and has no reason.
    case 'due_set':
      return line.derived
        ? m.case_event_due_set_derived({ date: due(line.to) })
        : m.case_event_due_set({ date: due(line.to) })
    case 'due_changed':
      if (line.derived) {
        return line.to
          ? m.case_event_due_changed_derived({
              from: due(line.from),
              to: due(line.to),
            })
          : m.case_event_due_cleared_derived()
      }
      return m.case_event_due_changed({
        from: due(line.from),
        to: due(line.to),
        reason,
      })
    // A link event reaches the page only with its other case (spec 0019, AC-9).
    case 'link_added':
    case 'link_removed':
      return linkWords(line)
    // A participant's read receipt names the minutes version read (spec 0020, AC-11).
    case 'minutes_read':
      return line.version === undefined
        ? m.case_event_minutes_read_unversioned()
        : m.case_event_minutes_read({ version: line.version })
    default:
      return m.case_event_other()
  }
}

function linkWords(line: TimelineLine): string {
  const link = line.link
  if (!link) return m.case_event_other()
  const { reference } = link
  if (line.kind === 'link_removed')
    return m.case_event_link_removed({ reference })
  if (link.kind === 'related') return m.case_event_link_related({ reference })
  return link.direction === 'outgoing'
    ? m.case_event_link_created_from({ reference })
    : m.case_event_link_spawned({ type: typeLabel(link.type), reference })
}

export function caseBadgeWord(badge: CaseBadge, type?: string): string {
  if (type === 'meeting') return meetingBadgeWord(badge)
  if (type === 'tea_deviation') return teaBadgeWord(badge)
  if (badge.kind === 'closed') return m.badge_closed()
  if (badge.kind === 'cancelled') return m.badge_cancelled()
  return badgeWord(badge)
}

// A meeting's due date is its date (spec 0020, AC-1): soon reads "Møte 12. november", past it
// while open reads "Referat mangler" (AC-14), never "Forfalt", and a cancelled one "Avlyst".
function meetingBadgeWord(badge: CaseBadge): string {
  switch (badge.kind) {
    case 'overdue':
      return m.meeting_minutes_missing()
    case 'due':
      return badge.today
        ? m.meeting_badge_today()
        : m.meeting_badge_soon({ date: dayText(badge.dueOn) })
    case 'new':
      return stepLabel('meeting', 'planned')
    case 'handling':
      return stepLabel('meeting', 'held')
    case 'cancelled':
      return stepLabel('meeting', 'cancelled')
    case 'closed':
      return m.badge_closed()
    case 'planned':
      return stepLabel('meeting', 'planned')
    case 'for_control':
    case 'invited':
    case 'confirm_minutes':
    case 'backfill':
    case 'write':
      return badgeWord(badge)
  }
}

// A TEA deviation's four day deadline as its chip (spec 0021, AC-5): "<n> dager igjen", "Frist i
// dag", or, in red, "<n> dager over fristen"; core's `backfill` badge, "Etterregistrering", takes
// the red chip's place for a historic registration, on the case page, the list and the inbox.
function teaBadgeWord(badge: CaseBadge): string {
  switch (badge.kind) {
    case 'overdue':
      return badge.days === 1
        ? m.tea_badge_overdue_one()
        : m.tea_badge_overdue({ days: badge.days })
    case 'due':
      if (badge.today) return m.tea_badge_today()
      return badge.days === 1
        ? m.tea_badge_day_left()
        : m.tea_badge_days_left({ days: badge.days })
    case 'closed':
      return m.badge_closed()
    case 'cancelled':
      return m.badge_cancelled()
    default:
      return badgeWord(badge)
  }
}

export function nextStepLine(page: CasePageData): string {
  // A follow up waits for its owner, not for a leader's assessment (spec 0019, AC-1).
  if (page.type === 'follow_up' && page.stage === 'new') {
    return page.offered.moves.length > 0
      ? m.case_next_follow_up_open()
      : m.case_next_follow_up_open_other()
  }
  // In control only the controller or a leader moves it (spec 0019, AC-6).
  if (page.type === 'follow_up' && page.step === 'for_control') {
    return page.offered.moves.length > 0
      ? m.case_next_follow_up_for_control()
      : m.case_next_follow_up_for_control_other()
  }
  if (page.type === 'follow_up' && page.stage === 'in_progress') {
    return m.case_next_follow_up_in_progress()
  }
  // A planned meeting waits for its organiser, not a leader's assessment (spec 0020).
  if (page.type === 'meeting' && page.stage === 'new') {
    return page.offered.moves.length > 0
      ? m.case_next_meeting_planned()
      : m.case_next_meeting_planned_other()
  }
  if (page.type === 'meeting' && page.stage === 'in_progress') {
    return m.case_next_meeting_held()
  }
  if (page.type === 'meeting' && page.stage === 'cancelled') {
    return m.case_next_meeting_cancelled()
  }
  // A hospitering waits for its date, then for each voice's part (spec 0026, AC-3, AC-5).
  if (page.type === 'hospitering' && page.stage === 'new') {
    return page.offered.moves.length > 0
      ? m.case_next_hospitering_planned()
      : m.case_next_hospitering_planned_other()
  }
  if (page.type === 'hospitering' && page.stage === 'in_progress') {
    return m.case_next_hospitering_observed()
  }
  if (page.type === 'hospitering' && page.stage === 'cancelled') {
    return m.case_next_hospitering_cancelled()
  }
  // A closed one of the faglig leder's waits for its count on the plan (AC-7).
  if (page.type === 'hospitering' && page.stage === 'closed') {
    return page.planCount?.kind === 'offer'
      ? m.case_next_hospitering_closed_count()
      : m.case_next_hospitering_closed()
  }
  switch (page.stage) {
    case 'closed':
      return m.case_next_closed()
    case 'cancelled':
      return m.case_next_cancelled()
    case 'in_progress':
      return m.case_next_handling()
    case 'new':
      return page.offered.moves.length > 0
        ? m.case_next_waiting()
        : m.case_next_reporter()
  }
}

// The two moves out of a follow up's control (spec 0019, AC-6): "Godkjenn og lukk" and "Send
// tilbake", or none for any other move.
export function controlMove(
  page: Pick<CasePageData, 'type' | 'step'>,
  move: CaseMove,
): 'approve' | 'send_back' | undefined {
  if (page.type !== 'follow_up' || page.step !== 'for_control') return undefined
  return move.stage === 'closed' ? 'approve' : 'send_back'
}

// A repeat of a move out of control (a lost first answer sent again) answers `not_found` when
// the first went through: it took the controller off the case, so the replay can no longer read
// it. The dialog then does what the `visible: false` success does. Only the controller and a
// leader are offered these moves, and a leader always sees the case, so no other `not_found` is
// read this way.
export function leftCase(
  page: Pick<CasePageData, 'type' | 'step'>,
  move: CaseMove,
  error: string,
): boolean {
  return error === 'not_found' && controlMove(page, move) !== undefined
}

// "Start behandling" into handling, "Lukk uten behandling" from a new case, "Lukk saken" after.
// The move carries its stage, so this reads no registry (spec 0018, AC-11).
export function moveLabel(page: CasePageData, move: CaseMove): string {
  if (page.type === 'tea_deviation') return teaMoveLabel(page, move)
  const control = controlMove(page, move)
  if (control === 'approve') return m.follow_up_control_approve()
  if (control === 'send_back') return m.follow_up_control_send_back()
  if (move.stage === 'closed') {
    return page.stage === 'new'
      ? m.case_move_close_unhandled()
      : m.case_move_close()
  }
  return move.stage === 'in_progress'
    ? startLabel(page.type)
    : stepLabel(page.type, move.to)
}

// A TEA deviation's moves, one step at a time (spec 0021, AC-1, AC-7).
function teaMoveLabel(page: CasePageData, move: CaseMove): string {
  if (move.stage === 'closed') return m.case_move_close()
  if (page.step === 'verifying' && move.to === 'correcting') {
    return m.tea_move_send_back()
  }
  switch (move.to) {
    case 'investigating':
      return m.tea_move_investigating()
    case 'correcting':
      return m.tea_move_correcting()
    case 'notifying':
      return m.tea_move_notifying()
    case 'verifying':
      return m.tea_move_verifying()
    default:
      return stepLabel(page.type, move.to)
  }
}

export function movesTo(move: CaseMove): 'closed' | 'other' {
  return move.stage === 'closed' ? 'closed' : 'other'
}

// The words for a refused case write; anything unexpected reads as "try again".
export function caseErrorText(error: string): string {
  switch (error) {
    case 'stale':
      return m.case_error_stale()
    case 'forbidden':
      return m.case_error_forbidden()
    // The viewer no longer sees the case (moved out of their area, or off it as a person).
    case 'not_found':
      return m.case_error_not_found()
    case 'owner_not_active':
      return m.case_error_owner_not_active()
    case 'reason_required':
      return m.case_error_reason_required()
    case 'section_required':
      return m.case_error_section_required()
    case 'case_frozen':
    case 'invalid_transition':
      return m.case_error_moved_on()
    case 'read_only':
      return m.case_error_read_only()
    case 'already_redacted':
      return m.case_error_already_redacted()
    case 'not_redactable':
      return m.case_error_not_redactable()
    case 'invalid_category':
      return m.case_error_invalid_category()
    case 'date_in_future':
      return m.case_error_date_in_future()
    case 'due_in_past':
      return m.case_error_due_in_past()
    case 'controller_is_owner':
      return m.case_error_controller_is_owner()
    case 'cannot_spawn':
      return m.case_error_cannot_spawn()
    case 'field_required':
      return m.case_error_field_required()
    case 'participant_required':
      return m.case_error_participant_required()
    case 'member_not_found':
      return m.case_error_member_not_found()
    case 'not_shareable':
    case 'invalid_share':
      return m.case_error_not_shareable()
    case 'person_not_found':
      return m.case_error_person_not_found()
    case 'invalid_correction':
      return m.case_error_invalid_correction()
    case 'invalid_content':
      return m.case_error_invalid_content()
    case 'meeting_in_future':
      return m.case_error_meeting_in_future()
    case 'invalid_source':
      return m.case_error_invalid_source()
    case 'owner_category_mismatch':
      return m.case_error_owner_category_mismatch()
    // The same refusal on a new owner alone (`FactsSection` names it so).
    case 'owner_category_mismatch_owner':
      return m.case_error_owner_category_mismatch_owner()
    case 'field_not_allowed':
      return m.case_error_field_not_allowed()
    // A refused write knows no count; the reloaded page shows it (`CasePageData.decisions`).
    case 'decisions_open':
      return m.case_error_decisions_open_any()
    // A TEA deviation (spec 0021, AC-14).
    case 'student_reference_invalid':
      return m.case_error_student_reference_invalid()
    case 'date_before_training':
      return m.case_error_date_before_training()
    case 'tsk_date_not_allowed':
      return m.case_error_tsk_date_not_allowed()
    case 'section_closed':
      return m.case_error_section_closed()
    case 'triage_not_tea':
      return m.case_error_triage_not_tea()
    case 'verification_failed':
      return m.case_error_verification_failed()
    // A hospitering (spec 0026, AC-11).
    case 'hospitering_in_future':
      return m.case_error_hospitering_in_future()
    case 'observer_required':
      return m.case_error_observer_required()
    case 'observed_required':
      return m.case_error_observed_required()
    case 'same_person':
      return m.case_error_same_person()
    case 'creator_not_involved':
      return m.case_error_creator_not_involved()
    case 'hospitering_counted':
      return m.case_error_hospitering_counted()
    default:
      return m.case_error_failed()
  }
}
