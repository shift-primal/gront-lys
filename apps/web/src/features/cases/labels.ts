import type { DeviationFoundBy, Severity } from '@gront-lys/core/cases'
import { osloWhen } from '@gront-lys/core/oslo'
import { m } from '@gront-lys/i18n/messages'

// Every case word the UI shows is a Paraglide message (spec 0007, AC-15). A type or step with
// no entry here is a bug, and `tests/features/cases/labels.test.ts` fails on it.

export const typeLabels: Readonly<Record<string, () => string>> = {
  deviation: () => m.case_type_deviation(),
}

export const stepLabels: Readonly<Record<string, () => string>> = {
  'deviation.reported': () => m.case_step_deviation_reported(),
  'deviation.handling': () => m.case_step_deviation_handling(),
  'deviation.closed': () => m.case_step_deviation_closed(),
  'deviation.cancelled': () => m.case_step_deviation_cancelled(),
}

export const sectionLabels: Readonly<Record<string, () => string>> = {
  'deviation.description': () => m.case_section_deviation_description(),
  'deviation.facts': () => m.case_section_deviation_facts(),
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
