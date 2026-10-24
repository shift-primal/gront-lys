import {
  type ChangeEntryTopic,
  lineStatus,
  type NoticeLine,
  type NoticePlace,
} from '@gront-lys/core/notice'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import {
  type RefusalOf,
  type RefusalWords,
  refusalWords,
} from '#/features/access/refusal-words'
import { dayText } from '#/features/cases/labels'
import { areaWord } from '#/features/teachers/words'
import type * as server from './server'

// The words of the change notice (spec 0038, AC-6, AC-12): each line from its kind and values,
// its deadline badge, and the server's refusals.

// Names by member id; `undefined` is an anonymised person.
export type Names = Readonly<Record<string, string | undefined>>

export function nameOf(names: Names, memberId: string): string {
  return names[memberId] ?? m.notice_anonymised()
}

export const topicWords: Readonly<Record<ChangeEntryTopic, () => string>> = {
  owner_changed: m.notice_topic_owner_changed,
  school_closing: m.notice_topic_school_closing,
  opening_hours_changed: m.notice_topic_opening_hours_changed,
  other: m.notice_topic_other,
}

function placeText(place: NoticePlace): string {
  return `${place.street}, ${place.postcode} ${place.city}`
}

export function lineText(
  line: NoticeLine,
  names: Names,
  classLabels: Readonly<Record<string, string>>,
): string {
  switch (line.kind) {
    case 'legal_name_changed':
      return line.to === undefined
        ? m.notice_line_legal_name_removed({ from: line.from })
        : m.notice_line_legal_name({ from: line.from, to: line.to })
    case 'org_number_changed':
      return m.notice_line_org_number({ from: line.from, to: line.to })
    case 'place_of_business_changed':
      return line.to === undefined
        ? m.notice_line_place_removed()
        : m.notice_line_place({ address: placeText(line.to) })
    case 'class_removed':
      return m.notice_line_class_removed({
        klasse: classLabels[line.classCode] ?? line.classCode,
      })
    case 'leader_changed':
      return m.notice_line_leader({ name: nameOf(names, line.memberId) })
    case 'deputy_area_changed':
      return line.memberId === undefined
        ? m.notice_line_deputy_none({ area: areaWord(line.area) })
        : m.notice_line_deputy({
            area: areaWord(line.area),
            name: nameOf(names, line.memberId),
          })
    case 'staff_started':
      return m.notice_line_staff_started({ name: nameOf(names, line.memberId) })
    case 'staff_left':
      return m.notice_line_staff_left({ name: nameOf(names, line.memberId) })
    case 'manual':
      return m.notice_line_manual({
        topic: topicWords[line.topic](),
        text: line.text,
      })
  }
}

// AC-6: the badge, in words and never by colour alone.
export function lineBadge(
  line: NoticeLine,
  today: string,
): { readonly tone: BadgeTone; readonly text: string } {
  const status = lineStatus(line, today)
  switch (status.state) {
    case 'no_deadline':
      return { tone: 'warning', text: m.notice_no_deadline() }
    case 'today':
      return { tone: 'warning', text: m.notice_due_today() }
    case 'overdue':
      return {
        tone: 'danger',
        text: m.notice_overdue({ date: dayText(status.due, true) }),
      }
    case 'upcoming':
      return {
        tone: 'warning',
        text:
          line.kind === 'staff_started' || line.kind === 'staff_left'
            ? m.notice_due_by({ date: dayText(status.due, true) })
            : m.notice_due_on({ date: dayText(status.due, true) }),
      }
  }
}

// AC-7: which of the three groups a line goes under.
export type LineGroup = 'straks' | 'staff' | 'other'

export function lineGroup(line: NoticeLine): LineGroup {
  if (line.kind === 'staff_started' || line.kind === 'staff_left') {
    return 'staff'
  }
  return line.kind === 'manual' ? 'other' : 'straks'
}

// Typed from the server functions, so a code without words fails to compile (issue 164).
const refusals: RefusalWords<RefusalOf<typeof server>> = {
  stale: m.notice_error_stale,
  read_only: m.schoolinfo_error_read_only,
  not_started: m.notice_error_not_started,
  nothing_to_send: m.notice_error_nothing_to_send,
  out_of_range: m.notice_error_out_of_range,
}

export function refusalText(error: string): string {
  return (refusalWords<() => string>(refusals, error) ?? m.admin_failed)()
}
