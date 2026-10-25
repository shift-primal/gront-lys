import type {
  CasePersonRole,
  DeviationFinding,
  DeviationFoundBy,
  DeviationOutcome,
  DeviationPartyRole,
  Severity,
  TeaCause,
  TeaFoundWhere,
  TeaNotificationDecision,
  TeaRegistrationType,
  TeaTiming,
  TeaVerificationResult,
} from '@gront-lys/core/cases'
import { osloWhen } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'

// Every case word the UI shows is a Paraglide message (spec 0007, AC-15). A type or step with
// no entry here is a bug, and `tests/features/cases/labels.test.ts` fails on it.

export const typeLabels: Readonly<Record<string, () => string>> = {
  deviation: () => m.case_type_deviation(),
  follow_up: () => m.case_type_follow_up(),
  hospitering: () => m.case_type_hospitering(),
  meeting: () => m.case_type_meeting(),
  tea_deviation: () => m.case_type_tea_deviation(),
}

// "Koblede saker" groups the linked cases under these, one heading per type (spec 0020, AC-13).
export const typeGroupLabels: Readonly<Record<string, () => string>> = {
  deviation: () => m.case_links_group_deviation(),
  follow_up: () => m.case_links_group_follow_up(),
  hospitering: () => m.case_links_group_hospitering(),
  meeting: () => m.case_links_group_meeting(),
  tea_deviation: () => m.case_links_group_tea_deviation(),
}

export const stepLabels: Readonly<Record<string, () => string>> = {
  'deviation.reported': () => m.case_step_deviation_reported(),
  'deviation.handling': () => m.case_step_deviation_handling(),
  'deviation.closed': () => m.case_step_deviation_closed(),
  'deviation.cancelled': () => m.case_step_deviation_cancelled(),
  'follow_up.open': () => m.case_step_follow_up_open(),
  'follow_up.in_progress': () => m.case_step_follow_up_in_progress(),
  'follow_up.for_control': () => m.case_step_follow_up_for_control(),
  'follow_up.closed': () => m.case_step_follow_up_closed(),
  'follow_up.cancelled': () => m.case_step_follow_up_cancelled(),
  'hospitering.planned': () => m.case_step_hospitering_planned(),
  'hospitering.observed': () => m.case_step_hospitering_observed(),
  'hospitering.closed': () => m.case_step_hospitering_closed(),
  'hospitering.cancelled': () => m.case_step_hospitering_cancelled(),
  'meeting.planned': () => m.case_step_meeting_planned(),
  'meeting.held': () => m.case_step_meeting_held(),
  'meeting.closed': () => m.case_step_meeting_closed(),
  'meeting.cancelled': () => m.case_step_meeting_cancelled(),
  'tea_deviation.reported': () => m.case_step_tea_deviation_reported(),
  'tea_deviation.investigating': () =>
    m.case_step_tea_deviation_investigating(),
  'tea_deviation.correcting': () => m.case_step_tea_deviation_correcting(),
  'tea_deviation.notifying': () => m.case_step_tea_deviation_notifying(),
  'tea_deviation.verifying': () => m.case_step_tea_deviation_verifying(),
  'tea_deviation.closed': () => m.case_step_tea_deviation_closed(),
  'tea_deviation.cancelled': () => m.case_step_tea_deviation_cancelled(),
}

export const sectionLabels: Readonly<Record<string, () => string>> = {
  'deviation.description': () => m.case_section_deviation_description(),
  'deviation.facts': () => m.case_section_deviation_facts(),
  'deviation.statements': () => m.case_section_deviation_statements(),
  'deviation.parties': () => m.case_section_deviation_parties(),
  'deviation.assessment': () => m.case_section_deviation_assessment(),
  'deviation.conclusion': () => m.case_section_deviation_conclusion(),
  'follow_up.description': () => m.case_section_follow_up_description(),
  'follow_up.subtasks': () => m.case_section_follow_up_subtasks(),
  'follow_up.progress': () => m.case_section_follow_up_progress(),
  'hospitering.plan': () => m.case_section_hospitering_plan(),
  'hospitering.observation': () => m.case_section_hospitering_observation(),
  'hospitering.reflection': () => m.case_section_hospitering_reflection(),
  'hospitering.fact_corrections': () =>
    m.case_section_hospitering_fact_corrections(),
  'hospitering.joint_closing': () => m.case_section_hospitering_joint_closing(),
  'hospitering.leader_comment': () =>
    m.case_section_hospitering_leader_comment(),
  'meeting.plan': () => m.case_section_meeting_plan(),
  'meeting.agenda': () => m.case_section_meeting_agenda(),
  'meeting.decisions': () => m.case_section_meeting_decisions(),
  'meeting.minutes': () => m.case_section_meeting_minutes(),
  'meeting.leader_note': () => m.case_section_meeting_leader_note(),
  'tea_deviation.report': () => m.case_section_tea_deviation_report(),
  'tea_deviation.triage': () => m.case_section_tea_deviation_triage(),
  'tea_deviation.investigation': () =>
    m.case_section_tea_deviation_investigation(),
  'tea_deviation.correction': () => m.case_section_tea_deviation_correction(),
  'tea_deviation.notification': () =>
    m.case_section_tea_deviation_notification(),
  'tea_deviation.verification': () =>
    m.case_section_tea_deviation_verification(),
  'tea_deviation.final_report': () =>
    m.case_section_tea_deviation_final_report(),
}

// Who a party is, and who gave a statement (spec 0018, AC-7, AC-8).
export const partyRoleLabels: Readonly<
  Record<DeviationPartyRole, () => string>
> = {
  affected_teacher: () => m.deviation_party_affected_teacher(),
  other_teacher: () => m.deviation_party_other_teacher(),
  student: () => m.deviation_party_student(),
  office: () => m.deviation_party_office(),
  other: () => m.deviation_party_other(),
}

// What the leader found (AC-9) and how the case ended (AC-10).
export const findingLabels: Readonly<Record<DeviationFinding, () => string>> = {
  deviation: () => m.deviation_finding_deviation(),
  guidance_need: () => m.deviation_finding_guidance_need(),
  complaint: () => m.deviation_finding_complaint(),
  misunderstanding: () => m.deviation_finding_misunderstanding(),
  other: () => m.deviation_finding_other(),
}

export const outcomeLabels: Readonly<Record<DeviationOutcome, () => string>> = {
  confirmed: () => m.deviation_outcome_confirmed(),
  partly_confirmed: () => m.deviation_outcome_partly_confirmed(),
  not_confirmed: () => m.deviation_outcome_not_confirmed(),
  reclassified: () => m.deviation_outcome_reclassified(),
}

// Who made the case, per type: a meeting is planned and a follow up created, not reported.
const reporterRoleLabels: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_person_role_reporter_follow_up(),
  hospitering: () => m.case_person_role_reporter_hospitering(),
  meeting: () => m.case_person_role_reporter_meeting(),
}

// A person's place on a case in "Personer" (spec 0018, AC-5).
export function personRoleLabel(role: CasePersonRole, type: string): string {
  switch (role) {
    case 'reporter':
      return reporterRoleLabels[type]?.() ?? m.case_person_role_reporter()
    case 'affected':
      return m.case_person_role_affected()
    case 'controller':
      return m.case_person_role_controller()
    case 'corrector':
      return m.case_person_role_corrector()
    case 'participant':
      return m.case_person_role_participant()
    case 'observer':
      return m.case_person_role_observer()
    case 'observed':
      return m.case_person_role_observed()
    default:
      return m.case_person_role_other()
  }
}

// The words of a timeline line for an entries section: "La til et faktum" (spec 0018, AC-7).
export const entryAddedLabels: Readonly<Record<string, () => string>> = {
  'deviation.facts': () => m.case_event_entry_added_facts(),
  'deviation.statements': () => m.case_event_entry_added_statements(),
  'follow_up.progress': () => m.case_event_entry_added_progress(),
  'hospitering.fact_corrections': () =>
    m.case_event_entry_added_fact_corrections(),
  'meeting.decisions': () => m.case_event_entry_added_decisions(),
  'tea_deviation.final_report': () =>
    m.case_event_entry_added_tea_final_report(),
}

// The words of a timeline line for a saved document section. The description keeps its words
// from spec 0007.
export const sectionSavedLabels: Readonly<Record<string, () => string>> = {
  'deviation.description': () => m.case_event_section_saved(),
  'deviation.parties': () => m.case_event_section_saved_parties(),
  'deviation.assessment': () => m.case_event_section_saved_assessment(),
  'deviation.conclusion': () => m.case_event_section_saved_conclusion(),
  'follow_up.description': () => m.case_event_section_saved(),
  'follow_up.subtasks': () => m.case_event_section_saved_subtasks(),
  'hospitering.plan': () => m.case_event_section_saved_hospitering_plan(),
  'hospitering.observation': () => m.case_event_section_saved_observation(),
  'hospitering.reflection': () => m.case_event_section_saved_reflection(),
  'hospitering.joint_closing': () => m.case_event_section_saved_joint_closing(),
  'hospitering.leader_comment': () =>
    m.case_event_section_saved_leader_comment(),
  'meeting.plan': () => m.case_event_section_saved_plan(),
  'meeting.agenda': () => m.case_event_section_saved_agenda(),
  'meeting.minutes': () => m.case_event_section_saved_minutes(),
  'meeting.leader_note': () => m.case_event_section_saved_leader_note(),
  'tea_deviation.report': () => m.case_event_section_saved_tea_report(),
  'tea_deviation.triage': () => m.case_event_section_saved_tea_triage(),
  'tea_deviation.investigation': () =>
    m.case_event_section_saved_tea_investigation(),
  'tea_deviation.correction': () => m.case_event_section_saved_tea_correction(),
  'tea_deviation.notification': () =>
    m.case_event_section_saved_tea_notification(),
  'tea_deviation.verification': () =>
    m.case_event_section_saved_tea_verification(),
}

// Keyed `<type>.<category>` (spec 0018, AC-2).
export const categoryLabels: Readonly<Record<string, () => string>> = {
  'deviation.vehicle_incident': () =>
    m.case_category_deviation_vehicle_incident(),
  'deviation.equipment': () => m.case_category_deviation_equipment(),
  'deviation.student_incident': () =>
    m.case_category_deviation_student_incident(),
  'deviation.broken_routine': () => m.case_category_deviation_broken_routine(),
  'deviation.near_miss': () => m.case_category_deviation_near_miss(),
  'deviation.other': () => m.case_category_deviation_other(),
  'follow_up.training_guidance': () =>
    m.case_category_follow_up_training_guidance(),
  'follow_up.process_change': () => m.case_category_follow_up_process_change(),
  'follow_up.documentation': () => m.case_category_follow_up_documentation(),
  'follow_up.equipment': () => m.case_category_follow_up_equipment(),
  'follow_up.other': () => m.case_category_follow_up_other(),
  'hospitering.leader': () => m.case_category_hospitering_leader(),
  'hospitering.collegial': () => m.case_category_hospitering_collegial(),
  'meeting.guidance': () => m.case_category_meeting_guidance(),
  'meeting.follow_up': () => m.case_category_meeting_follow_up(),
  'meeting.debrief': () => m.case_category_meeting_debrief(),
  'meeting.clarification': () => m.case_category_meeting_clarification(),
  'meeting.escalated_deviation': () =>
    m.case_category_meeting_escalated_deviation(),
  'meeting.all_staff': () => m.case_category_meeting_all_staff(),
  'meeting.other': () => m.case_category_meeting_other(),
  'tea_deviation.not_registered': () =>
    m.case_category_tea_deviation_not_registered(),
  'tea_deviation.wrong_date': () => m.case_category_tea_deviation_wrong_date(),
  'tea_deviation.wrong_course': () =>
    m.case_category_tea_deviation_wrong_course(),
  'tea_deviation.wrong_student': () =>
    m.case_category_tea_deviation_wrong_student(),
  'tea_deviation.wrong_teacher': () =>
    m.case_category_tea_deviation_wrong_teacher(),
  'tea_deviation.wrong_class': () =>
    m.case_category_tea_deviation_wrong_class(),
  'tea_deviation.duplicate': () => m.case_category_tea_deviation_duplicate(),
  'tea_deviation.other': () => m.case_category_tea_deviation_other(),
}

// Where a TEA error was found, the kind of registration, and the likely cause (spec 0021, AC-2).
export const teaFoundWhereLabels: Readonly<
  Record<TeaFoundWhere, () => string>
> = {
  reporting: () => m.tea_found_where_reporting(),
  tea_check: () => m.tea_found_where_tea_check(),
  svv_notice: () => m.tea_found_where_svv_notice(),
  other: () => m.tea_found_where_other(),
}

export const teaRegistrationLabels: Readonly<
  Record<TeaRegistrationType, () => string>
> = {
  ordinary: () => m.tea_registration_ordinary(),
  backfill: () => m.tea_registration_backfill(),
}

export const teaCauseLabels: Readonly<Record<TeaCause, () => string>> = {
  human_error: () => m.tea_cause_human_error(),
  missing_routine: () => m.tea_cause_missing_routine(),
  misread_rules: () => m.tea_cause_misread_rules(),
  system_error: () => m.tea_cause_system_error(),
  transfer: () => m.tea_cause_transfer(),
  svv_notice: () => m.tea_cause_svv_notice(),
  unknown: () => m.tea_cause_unknown(),
}

// The late flags core stores (spec 0021, AC-6), and the notification and check choices (AC-4).
export const teaTimingLabels: Readonly<Record<TeaTiming, () => string>> = {
  on_time: () => m.tea_timing_on_time(),
  late: () => m.tea_timing_late(),
  unknown: () => m.tea_timing_unknown(),
}

export const teaNotificationLabels: Readonly<
  Record<
    TeaNotificationDecision,
    { readonly label: () => string; readonly description: () => string }
  >
> = {
  notified: {
    label: () => m.tea_notification_notified(),
    description: () => m.tea_notification_notified_description(),
  },
  not_reportable: {
    label: () => m.tea_notification_not_reportable(),
    description: () => m.tea_notification_not_reportable_description(),
  },
}

export const teaVerificationLabels: Readonly<
  Record<TeaVerificationResult, () => string>
> = {
  correct: () => m.tea_verification_correct(),
  still_wrong: () => m.tea_verification_still_wrong(),
}

// How a deviation was found (spec 0018, AC-3).
export const foundByLabels: Readonly<Record<DeviationFoundBy, () => string>> = {
  own_observation: () => m.deviation_found_by_own_observation(),
  teacher_report: () => m.deviation_found_by_teacher_report(),
  student_feedback: () => m.deviation_found_by_student_feedback(),
  hospitering: () => m.deviation_found_by_hospitering(),
  office_report: () => m.deviation_found_by_office_report(),
  routine_control: () => m.deviation_found_by_routine_control(),
  other: () => m.deviation_found_by_other(),
}

export function typeLabel(type: string): string {
  return typeLabels[type]?.() ?? m.case_event_other()
}

export function stepLabel(type: string, step: string): string {
  return stepLabels[`${type}.${step}`]?.() ?? m.case_event_other()
}

// What the move dialog says while a `sectionRequired` section is missing (spec 0018, AC-11): the
// line in place of the move button, and the link to the section. A rule the move may skip with a
// reason (`orReason`, spec 0026) also names that reason's field.
export const sectionRequiredLabels: Readonly<
  Record<
    string,
    {
      readonly line: () => string
      readonly link: () => string
      // The record's main action while the section is missing ("Skriv konklusjonen").
      readonly task?: () => string
      readonly reason?: () => string
    }
  >
> = {
  'deviation.conclusion': {
    line: () => m.case_move_needs_deviation_conclusion(),
    link: () => m.case_move_needs_deviation_conclusion_link(),
    task: () => m.case_task_deviation_conclusion(),
  },
  // Or a reason to close without it (spec 0026, AC-6).
  'hospitering.joint_closing': {
    line: () => m.case_move_needs_hospitering_joint_closing(),
    link: () => m.case_move_needs_hospitering_joint_closing_link(),
    reason: () => m.case_move_needs_hospitering_joint_closing_reason(),
  },
  'meeting.minutes': {
    line: () => m.case_move_needs_meeting_minutes(),
    link: () => m.case_move_needs_meeting_minutes_link(),
    task: () => m.case_task_meeting_minutes(),
  },
  // Saved in this step (spec 0021, AC-7): after a send back or a reopen an old save does not count.
  'tea_deviation.triage': {
    line: () => m.case_move_needs_tea_triage(),
    link: () => m.case_move_needs_tea_triage_link(),
    task: () => m.case_task_tea_triage(),
  },
  'tea_deviation.investigation': {
    line: () => m.case_move_needs_tea_investigation(),
    link: () => m.case_move_needs_tea_investigation_link(),
    task: () => m.case_task_tea_investigation(),
  },
  'tea_deviation.correction': {
    line: () => m.case_move_needs_tea_correction(),
    link: () => m.case_move_needs_tea_correction_link(),
    task: () => m.case_task_tea_correction(),
  },
  'tea_deviation.notification': {
    line: () => m.case_move_needs_tea_notification(),
    link: () => m.case_move_needs_tea_notification_link(),
    task: () => m.case_task_tea_notification(),
  },
  'tea_deviation.verification': {
    line: () => m.case_move_needs_tea_verification(),
    link: () => m.case_move_needs_tea_verification_link(),
    task: () => m.case_task_tea_verification(),
  },
}

export function sectionRequiredText(
  type: string,
  section: string,
): {
  readonly line: string
  readonly link: string
  readonly task: string
  readonly reason: string
} {
  const words = sectionRequiredLabels[`${type}.${section}`]
  return {
    line: words?.line() ?? m.case_error_section_required(),
    link: words?.link() ?? sectionLabel(type, section),
    task: words?.task?.() ?? words?.link() ?? sectionLabel(type, section),
    reason: words?.reason?.() ?? m.case_field_reason(),
  }
}

export function sectionLabel(type: string, key: string): string {
  return sectionLabels[`${type}.${key}`]?.() ?? m.case_event_other()
}

// "Ikke satt" for none, which every case from before spec 0018 has.
export function categoryLabel(
  type: string,
  category: string | undefined,
): string {
  if (category === undefined) return m.case_category_none()
  return categoryLabels[`${type}.${category}`]?.() ?? m.case_event_other()
}

const severityLabels: Readonly<Record<Severity, () => string>> = {
  low: () => m.severity_low(),
  medium: () => m.severity_medium(),
  high: () => m.severity_high(),
  critical: () => m.severity_critical(),
}

// What the severity is called on a type: "Prioritet" on a follow up (spec 0019, AC-1).
const severityTerms: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_fact_priority(),
}

export function severityTerm(type: string): string {
  return severityTerms[type]?.() ?? m.case_fact_severity()
}

// The timeline line and the fact for the case's first event: a deviation is reported, a follow up
// is created (spec 0019).
const createdLines: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_event_created_follow_up(),
  hospitering: () => m.case_event_created_hospitering(),
  meeting: () => m.case_event_created_meeting(),
  tea_deviation: () => m.case_event_created_tea(),
}

export function createdLine(type: string): string {
  return createdLines[type]?.() ?? m.case_event_created()
}

const createdTerms: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_fact_created_follow_up(),
  hospitering: () => m.case_fact_created_hospitering(),
  meeting: () => m.case_fact_created_meeting(),
}

export function createdTerm(type: string): string {
  return createdTerms[type]?.() ?? m.case_fact_reported()
}

// Cancelling, per type (spec 0007, AC-11): "Avlys møtet" on a meeting (spec 0020, AC-7), "Avbryt
// saken" on every other case. The menu item, the dialog's title and warning, and the toast.
export type CancelWords = {
  readonly action: () => string
  readonly warning: () => string
  readonly done: () => string
}

const cancelWordsByType: Readonly<Record<string, CancelWords>> = {
  hospitering: {
    action: () => m.case_cancel_hospitering(),
    warning: () => m.case_cancel_hospitering_warning(),
    done: () => m.case_moved_cancelled_hospitering(),
  },
  meeting: {
    action: () => m.case_cancel_meeting(),
    warning: () => m.case_cancel_meeting_warning(),
    done: () => m.case_moved_cancelled_meeting(),
  },
}

const defaultCancelWords: CancelWords = {
  action: () => m.case_cancel(),
  warning: () => m.case_cancel_warning(),
  done: () => m.case_moved_cancelled(),
}

export function cancelWords(type: string): CancelWords {
  return cancelWordsByType[type] ?? defaultCancelWords
}

// The first move into work, and what "Neste steg" says while the case waits for it.
const startLabels: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_move_start_follow_up(),
  hospitering: () => m.case_move_start_hospitering(),
  meeting: () => m.case_move_start_meeting(),
}

export function startLabel(type: string): string {
  return startLabels[type]?.() ?? m.case_move_start()
}

// The toast after a move that keeps the case open. On a follow up and a meeting that is only the
// start move, so it says what started; every other type says the case is in handling.
const movedOpenLabels: Readonly<Record<string, () => string>> = {
  follow_up: () => m.case_moved_started_follow_up(),
  hospitering: () => m.case_moved_observed_hospitering(),
  meeting: () => m.case_moved_held_meeting(),
}

export function movedOpenLabel(type: string): string {
  return movedOpenLabels[type]?.() ?? m.case_moved_handling()
}

// What the due date is called on a type: "Dato" on a meeting, the meeting date (spec 0020, AC-1).
const dueTerms: Readonly<Record<string, () => string>> = {
  hospitering: () => m.case_fact_hospitering_date(),
  meeting: () => m.case_fact_meeting_date(),
}

export function dueTerm(type: string): string {
  return dueTerms[type]?.() ?? m.case_fact_due()
}

// A meeting's date as its title default shows it: "12.11.2026" (spec 0020, AC-3).
export function numericDayText(day: string): string {
  const [year, month, date] = day.split('-')
  return `${date}.${month}.${year}`
}

export function severityLabel(severity: Severity | undefined): string {
  return severity ? severityLabels[severity]() : m.severity_none()
}

// A YYYY-MM-DD day, read as UTC so the day never shifts: "3. oktober", or with its year.
const dayFormat = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})
const dayYearFormat = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export function dayText(day: string, withYear = false): string {
  const date = new Date(`${day}T00:00:00Z`)
  return (withYear ? dayYearFormat : dayFormat).format(date)
}

// The same day with its weekday and year, "lørdag 3. oktober 2026", where a wrong typed date or a
// deadline on a weekend should show (issue 237).
const weekdayDayYearFormat = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const weekdayFormat = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  timeZone: 'UTC',
})

export function weekdayDayText(day: string): string {
  return weekdayDayYearFormat.format(new Date(`${day}T00:00:00Z`))
}

// The weekday alone, "lørdag".
export function weekdayText(day: string): string {
  return weekdayFormat.format(new Date(`${day}T00:00:00Z`))
}

// When something happened, in Europe/Oslo (spec 0007): "i dag kl. 08.12", "i går kl. 14.30",
// "3. oktober", "3. oktober 2025". `now` comes from the server with the data, so the server and
// the browser draw the same words.
export function whenText(at: Date, now: Date): string {
  const when = osloWhen(at, now)
  switch (when.kind) {
    case 'today':
      return m.when_today({ time: when.time })
    case 'yesterday':
      return m.when_yesterday({ time: when.time })
    case 'date':
      return dayText(when.day)
    case 'dateWithYear':
      return dayText(when.day, true)
  }
}
