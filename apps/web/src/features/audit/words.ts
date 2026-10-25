import type {
  AuditArea,
  AuditEventKind,
  AuditSource,
} from '@gront-lys/core/audit'
import type { CaseEventKind } from '@gront-lys/core/cases'
import type { PlatformEventKind } from '@gront-lys/core/platform'
import type {
  MemberEventKind,
  MemberRole,
  SchoolLogKind,
} from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { numericDayText } from '#/features/cases/labels'
import type {
  AuditActor,
  AuditLine,
  AuditLogPage,
  RetentionDays,
} from './actions'

// The school log's words (spec 0016, AC-1, AC-3, AC-12): the time, who did it, and what was done in
// plain bokmål, one message per kind of each of the five logs, never a code.

const stampFormat = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// `dd.mm.yyyy HH:mm` in Europe/Oslo, whatever zone the runtime is in (AC-1).
export function auditTime(at: string): string {
  const parts = Object.fromEntries(
    stampFormat.formatToParts(new Date(at)).map((p) => [p.type, p.value]),
  )
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`
}

const roleWords: Readonly<Record<MemberRole, () => string>> = {
  faglig_leder: m.audit_role_faglig_leder,
  deputy_lead: m.audit_role_deputy_lead,
  teacher: m.audit_role_teacher,
  office: m.audit_role_office,
}

export function auditRoleWord(role: MemberRole): string {
  return roleWords[role]()
}

// "Kari Nordmann, faglig leder", "Slettet bruker", or support or the app itself (AC-3).
export function actorText(actor: AuditActor): string {
  if (actor.kind === 'support') return m.audit_actor_support()
  if (actor.kind === 'system') return m.audit_actor_system()
  if (!actor.name) return m.audit_deleted_user()
  return actor.role
    ? m.audit_actor_with_role({
        name: actor.name,
        role: auditRoleWord(actor.role),
      })
    : actor.name
}

// The roles of a role change, and what a printout printed (spec 0036, AC-16).
type WordsInput = {
  readonly from: string
  readonly to: string
  readonly year?: number
  readonly reference?: string
  readonly withNotes?: boolean
  // A sent change notice printed again, as YYYY-MM-DD (spec 0038, AC-20).
  readonly sentOn?: string
}
type Words = (input: WordsInput) => string

export const memberEventWords: Readonly<Record<MemberEventKind, Words>> = {
  member_invited: ({ to }) => m.audit_m_member_invited({ role: to }),
  invite_resent: () => m.audit_m_invite_resent(),
  invite_withdrawn: () => m.audit_m_invite_withdrawn(),
  invite_accepted: () => m.audit_m_invite_accepted(),
  member_deactivated: () => m.audit_m_member_deactivated(),
  member_reactivated: () => m.audit_m_member_reactivated(),
  role_changed: ({ from, to }) => m.audit_m_role_changed({ from, to }),
  password_reset_sent: () => m.audit_m_password_reset_sent(),
  contact_changed: () => m.audit_m_contact_changed(),
  contact_permission_changed: () => m.audit_m_contact_permission_changed(),
  health_changed: () => m.audit_m_health_changed(),
  health_removed: () => m.audit_m_health_removed(),
  employment_changed: () => m.audit_m_employment_changed(),
  teaching_changed: () => m.audit_m_teaching_changed(),
  competence_added: () => m.audit_m_competence_added(),
  competence_changed: () => m.audit_m_competence_changed(),
  competence_removed: () => m.audit_m_competence_removed(),
  two_factor_reset: () => m.audit_m_two_factor_reset(),
  authorisation_added: () => m.audit_m_authorisation_added(),
  authorisation_confirmed: () => m.audit_m_authorisation_confirmed(),
  authorisation_ended: () => m.audit_m_authorisation_ended(),
  authorisation_removed: () => m.audit_m_authorisation_removed(),
  deputy_area_assigned: () => m.audit_m_deputy_area_assigned(),
  deputy_area_ended: () => m.audit_m_deputy_area_ended(),
  approval_period_changed: () => m.audit_m_approval_period_changed(),
  approval_period_removed: () => m.audit_m_approval_period_removed(),
  continuing_education_added: () => m.audit_m_continuing_education_added(),
  continuing_education_removed: () => m.audit_m_continuing_education_removed(),
  special_education_changed: () => m.audit_m_special_education_changed(),
}

export const schoolEventWords: Readonly<Record<SchoolLogKind, Words>> = {
  legal_name_changed: () => m.audit_s_legal_name_changed(),
  org_number_changed: () => m.audit_s_org_number_changed(),
  place_of_business_changed: () => m.audit_s_place_of_business_changed(),
  // The change notice's own steps (spec 0038, AC-16).
  change_notice_started: () => m.audit_s_change_notice_started(),
  change_notice_sent: () => m.audit_s_change_notice_sent(),
  change_line_dismissed: () => m.audit_s_change_line_dismissed(),
  change_line_restored: () => m.audit_s_change_line_restored(),
  change_entry_added: () => m.audit_s_change_entry_added(),
  change_entry_removed: () => m.audit_s_change_entry_removed(),
}

export const caseEventWords: Readonly<Record<CaseEventKind, Words>> = {
  created: () => m.audit_c_created(),
  step_changed: () => m.audit_c_step_changed(),
  closed: () => m.audit_c_closed(),
  cancelled: () => m.audit_c_cancelled(),
  reopened: () => m.audit_c_reopened(),
  title_changed: () => m.audit_c_title_changed(),
  severity_changed: () => m.audit_c_severity_changed(),
  owner_changed: () => m.audit_c_owner_changed(),
  class_changed: () => m.audit_c_class_changed(),
  due_set: () => m.audit_c_due_set(),
  due_changed: () => m.audit_c_due_changed(),
  note_added: () => m.audit_c_note_added(),
  entry_added: () => m.audit_c_entry_added(),
  section_saved: () => m.audit_c_section_saved(),
  person_added: () => m.audit_c_person_added(),
  person_removed: () => m.audit_c_person_removed(),
  audience_changed: () => m.audit_c_audience_changed(),
  entry_shared: () => m.audit_c_entry_shared(),
  entry_unshared: () => m.audit_c_entry_unshared(),
  category_changed: () => m.audit_c_category_changed(),
  link_added: () => m.audit_c_link_added(),
  link_removed: () => m.audit_c_link_removed(),
  minutes_read: () => m.audit_c_minutes_read(),
}

export const platformEventWords: Readonly<Record<PlatformEventKind, Words>> = {
  admin_created: () => m.audit_p_admin_created(),
  school_created: () => m.audit_p_school_created(),
  school_renamed: () => m.audit_p_school_renamed(),
  dpa_recorded: () => m.audit_p_dpa_recorded(),
  school_paused: () => m.audit_p_school_paused(),
  school_resumed: () => m.audit_p_school_resumed(),
  school_closed: () => m.audit_p_school_closed(),
  leader_invited: () => m.audit_p_leader_invited(),
  invite_resent: () => m.audit_p_invite_resent(),
  invite_withdrawn: () => m.audit_p_invite_withdrawn(),
  two_factor_reset: () => m.audit_p_two_factor_reset(),
}

export const auditEventWords: Readonly<Record<AuditEventKind, Words>> = {
  school_opened: () => m.audit_a_school_opened(),
  audit_log_viewed: () => m.audit_a_audit_log_viewed(),
  teacher_card_viewed: () => m.audit_a_teacher_card_viewed(),
  // The plan alone, or with its executions (issue 236); a row from before migration 0046 has no
  // flag and was always printed with them.
  plan_printed: ({ year, withNotes }) =>
    year === undefined
      ? m.case_event_other()
      : withNotes === false
        ? m.audit_a_plan_printed({ year: String(year) })
        : m.audit_a_plan_printed_executions({ year: String(year) }),
  case_printed: ({ reference, withNotes }) =>
    reference === undefined
      ? m.case_event_other()
      : withNotes
        ? m.audit_a_case_printed_notes({ reference })
        : m.audit_a_case_printed({ reference }),
  approvals_printed: () => m.audit_a_approvals_printed(),
  change_notice_printed: ({ sentOn }) =>
    sentOn === undefined
      ? m.audit_a_change_notice_printed()
      : m.audit_a_change_notice_reprinted({ date: numericDayText(sentOn) }),
}

const wordsBySource: Readonly<
  Record<AuditSource, Readonly<Record<string, Words>>>
> = {
  m: memberEventWords,
  s: schoolEventWords,
  c: caseEventWords,
  p: platformEventWords,
  a: auditEventWords,
}

// The "Område" filter's words (AC-4).
export const areaWords: Readonly<Record<AuditArea, () => string>> = {
  people: m.audit_area_people,
  school: m.audit_area_school,
  cases: m.audit_area_cases,
  support: m.audit_area_support,
  access: m.audit_area_access,
}

// What was done (AC-1). A kind with no words yet (a newer row read by an older build) reads as its
// log's plain "changed something" rather than a code.
export function actionText(
  line: Pick<AuditLine, 'source' | 'kind' | 'fromRole' | 'toRole'> &
    Partial<Pick<AuditLine, 'object' | 'withNotes'>>,
): string {
  const words = wordsBySource[line.source][line.kind]
  if (!words) return m.case_event_other()
  const object = line.object ?? { kind: 'school' }
  return words({
    from: line.fromRole ? auditRoleWord(line.fromRole) : '',
    to: line.toRole ? auditRoleWord(line.toRole) : '',
    year: object.kind === 'plan' ? object.year : undefined,
    reference: object.kind === 'case' ? object.reference : undefined,
    withNotes: line.withNotes,
    sentOn: object.kind === 'notice' ? object.sentOn : undefined,
  })
}

// AC-10: changes go at five years and reads at one, each with when its oldest entry goes, as
// dd.mm.yyyy.
export function retentionText(retention: AuditLogPage['retention']): string {
  const oldest = (days: RetentionDays | undefined) =>
    days
      ? [
          m.audit_retention_oldest({
            oldest: numericDayText(days.oldestDay),
            deletesBy: numericDayText(days.deletesBy),
          }),
        ]
      : []
  return [
    m.audit_retention_changes(),
    ...oldest(retention.changes),
    m.audit_retention_reads(),
    ...oldest(retention.reads),
    m.audit_retention_cases(),
  ].join(' ')
}
