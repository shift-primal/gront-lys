import {
  type DeviationAssessment,
  type DeviationConclusion,
  type DeviationParties,
  type TeaCorrection,
  type TeaDeadlineView,
  type TeaInvestigation,
  type TeaNotification,
  type TeaReport,
  type TeaTriage,
  type TeaVerification,
  teaNotRegistered,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import type { CasePageData, DescriptionData } from './actions'
import { memberName } from './case-words'
import {
  dayText,
  findingLabels,
  foundByLabels,
  numericDayText,
  outcomeLabels,
  partyRoleLabels,
  teaCauseLabels,
  teaFoundWhereLabels,
  teaNotificationLabels,
  teaRegistrationLabels,
  teaTimingLabels,
  teaVerificationLabels,
  weekdayText,
} from './labels'

// A section of an avvik or a TEA avvik as labelled rows, the same on the case page and in its
// printout (spec 0036, AC-13): the page lays the rows out as a description list, the PDF as
// lines. `prose` marks free text kept as written. The free text that leads a section (a
// description, an assessment) is `text`, shown above the rows.

export type SectionRow = {
  readonly term: string
  readonly detail: string
  readonly prose?: true
}

export type SectionRows = {
  readonly text?: string
  readonly rows: readonly SectionRow[]
}

type Names = CasePageData['names']

// A TEA date as "tirsdag 03.11.2026", or "Ikke oppgitt". The weekday lets a reader catch a typed
// date that does not match the week (issue 237).
export function teaDay(value: string | undefined): string {
  return value
    ? `${weekdayText(value)} ${numericDayText(value)}`
    : m.tea_not_given()
}

const prose = (term: string, text: string | undefined): SectionRow =>
  text
    ? { term, detail: text, prose: true }
    : { term, detail: m.tea_not_given() }

// "Hva det gjelder" on an avvik (spec 0018, AC-4).
export function descriptionRows(
  description: DescriptionData,
  names: Names,
): SectionRows {
  const suggested = description.suggestedAffectedMemberId
  return {
    text: description.text || m.case_description_empty(),
    rows: [
      {
        term: m.case_detail_occurred(),
        detail: description.occurredOn
          ? dayText(description.occurredOn, true)
          : m.case_detail_none(),
      },
      {
        term: m.case_detail_found_by(),
        detail: description.foundBy
          ? foundByLabels[description.foundBy]()
          : m.case_detail_none(),
      },
      // Kept and shown whatever the category is now (AC-4).
      ...(description.vehicle
        ? [{ term: m.case_detail_vehicle(), detail: description.vehicle }]
        : []),
      ...(suggested
        ? [
            {
              term: m.case_detail_affected(),
              detail: memberName(names, suggested),
            },
          ]
        : []),
    ],
  }
}

// "Parter": each party by its role, a member by name (a removed one says so) or a free label.
export function partiesRows(
  parties: DeviationParties | undefined,
  names: Names,
): SectionRows {
  const list = parties?.parties ?? []
  if (list.length === 0) return { text: m.case_parties_empty(), rows: [] }
  return {
    rows: list.map((party) => ({
      term: partyRoleLabels[party.role](),
      detail:
        'memberId' in party
          ? (names[party.memberId] ?? m.case_party_name_removed())
          : party.label,
    })),
  }
}

export function assessmentRows(
  content: DeviationAssessment | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    text: content.text,
    rows: [
      {
        term: m.case_detail_finding(),
        detail: findingLabels[content.finding](),
      },
      {
        term: m.case_detail_immediate_action(),
        detail: content.immediateAction
          ? m.case_detail_immediate_yes()
          : m.case_detail_immediate_no(),
      },
    ],
  }
}

export function conclusionRows(
  content: DeviationConclusion | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    text: content.text,
    rows: [
      {
        term: m.case_detail_outcome(),
        detail: outcomeLabels[content.outcome](),
      },
    ],
  }
}

// "Meldingen" (spec 0021, AC-3): the elevnummer, never a name. `errorType` is the case's category.
export function teaReportRows(
  content: TeaReport | undefined,
  errorType: string | undefined,
  names: Names,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  const unreported = errorType === teaNotRegistered
  return {
    rows: [
      {
        term: m.tea_field_student_reference(),
        detail: content.studentReference,
      },
      { term: m.tea_field_training_on(), detail: teaDay(content.trainingOn) },
      {
        term: m.tea_field_teacher(),
        detail: content.teacherMemberId
          ? memberName(names, content.teacherMemberId)
          : m.tea_not_given(),
      },
      {
        term: m.tea_field_course(),
        detail: content.course ?? m.tea_not_given(),
      },
      { term: m.tea_field_found_on(), detail: teaDay(content.foundOn) },
      {
        term: m.tea_field_found_where(),
        detail: teaFoundWhereLabels[content.foundWhere](),
      },
      {
        term: m.tea_field_tsk_reported_on(),
        detail: unreported
          ? m.tea_not_reported()
          : teaDay(content.tskReportedOn),
      },
      // Computed and stored by the server (AC-6); training never reported has no report date.
      ...(unreported
        ? []
        : [
            {
              term: m.tea_timing_report(),
              detail: teaTimingLabels[content.reportTiming](),
            },
          ]),
      {
        term: m.tea_field_registration_type(),
        detail: teaRegistrationLabels[content.registrationType](),
      },
      {
        term: m.tea_field_cause(),
        detail: content.cause
          ? teaCauseLabels[content.cause]()
          : m.tea_not_given(),
      },
      prose(m.tea_field_text(), content.text),
    ],
  }
}

// "Vurdering av meldingen", kept on an older case that saved it (spec 0035, AC-2).
export function teaTriageRows(content: TeaTriage | undefined): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    rows: [
      {
        term: m.tea_field_is_tea_error(),
        detail: content.isTeaError
          ? m.tea_is_tea_error_yes()
          : m.tea_is_tea_error_no(),
      },
    ],
    text: content.text,
  }
}

export function teaInvestigationRows(
  content: TeaInvestigation | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    rows: [
      {
        term: m.tea_field_investigation_cause(),
        detail: teaCauseLabels[content.cause](),
      },
      prose(m.tea_field_investigation_text(), content.text),
    ],
  }
}

// "Retting i TSK". "Rettet" says "I tide" or "For sent" only where the four day deadline holds for
// the fix (issue 237), compared fresh with `deadline`; a fix of content that was reported in time
// has no deadline, so it shows only the day it was registered.
export function teaCorrectionRows(
  content: TeaCorrection | undefined,
  names: Names,
  deadline: TeaDeadlineView | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  const timing =
    deadline?.kind === 'met'
      ? teaTimingLabels.on_time()
      : deadline?.kind === 'missed'
        ? teaTimingLabels.late()
        : undefined
  return {
    rows: [
      prose(m.tea_field_correction_action(), content.action),
      {
        term: m.tea_field_registered_on(),
        detail: teaDay(content.registeredOn),
      },
      ...(timing ? [{ term: m.tea_timing_correction(), detail: timing }] : []),
      ...(content.registeredByMemberId
        ? [
            {
              term: m.tea_field_registered_by(),
              detail: memberName(names, content.registeredByMemberId),
            },
          ]
        : []),
      {
        term: m.tea_field_student_record(),
        detail: content.studentRecordUpdated
          ? m.tea_student_record_updated()
          : m.tea_student_record_not_updated(),
      },
    ],
  }
}

export function teaNotificationRows(
  content: TeaNotification | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    rows: [
      {
        term: m.tea_field_notification_decision(),
        detail: teaNotificationLabels[content.decision].label(),
      },
      content.decision === 'notified'
        ? {
            term: m.tea_field_notified_on(),
            detail: teaDay(content.notifiedOn),
          }
        : prose(m.tea_field_not_reportable_reason(), content.reason),
      prose(m.tea_field_authority_feedback(), content.authorityFeedback),
    ],
  }
}

export function teaVerificationRows(
  content: TeaVerification | undefined,
): SectionRows {
  if (!content) return { text: m.case_document_empty(), rows: [] }
  return {
    rows: [
      { term: m.tea_field_checked_on(), detail: teaDay(content.checkedOn) },
      {
        term: m.tea_field_verification_result(),
        detail: teaVerificationLabels[content.result](),
      },
      prose(m.tea_field_verification_text(), content.text),
    ],
  }
}
